// Pull projects + tasks from Zoho Projects into Postgres, then re-score confidence.
import type { Prisma } from "@prisma/client";
import { prisma, getState, setState } from "../db";
import { config } from "../config";
import { bucketFor, blockedTypeFor } from "../status";
import { zgetAll, zget, resolvePortalId, listFrom } from "./client";
import { contractFieldsOf, hasContractFields } from "./contractFields";
import { normalizeProject, normalizeTask, type NormPerson, type NormTask } from "./normalize";
import { refreshConfidence } from "../jobs/confidence";
import { acquireLock, releaseLock } from "../lock";

// The same few people appear on every task: remember them for a few minutes instead of
// writing each person once per task (thousands of queries per full sync).
let personMemo = { at: 0, map: new Map<string, Promise<string | null>>() };
function upsertPerson(p: NormPerson): Promise<string | null> {
  if (Date.now() - personMemo.at > 10 * 60_000) personMemo = { at: Date.now(), map: new Map() };
  const key = `${p.email?.toLowerCase() ?? ""}|${p.zohoUserId ?? ""}|${p.name ?? ""}`;
  let hit = personMemo.map.get(key);
  if (!hit) {
    hit = upsertPersonNow(p).catch((e) => { personMemo.map.delete(key); throw e; });
    personMemo.map.set(key, hit);
  }
  return hit;
}

async function upsertPersonNow(p: NormPerson): Promise<string | null> {
  const email = p.email?.toLowerCase();
  if (!email) {
    // User-type custom fields may carry only an id and a name: match an existing person, never create one
    const byId = p.zohoUserId ? await prisma.user.findUnique({ where: { zohoUserId: p.zohoUserId } }) : null;
    if (byId) return byId.id;
    const byName = p.name ? await prisma.user.findMany({ where: { name: { equals: p.name, mode: "insensitive" } }, take: 2 }) : [];
    return byName.length === 1 ? byName[0].id : null;
  }
  const role = config.adminEmails.includes(email) ? "ADMIN" : undefined;
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name: p.name, zohoUserId: p.zohoUserId, role: role ?? "MEMBER" },
    update: { name: p.name, ...(p.zohoUserId ? { zohoUserId: p.zohoUserId } : {}), ...(role ? { role } : {}) },
  });
  return user.id;
}

const sameDay = (a?: Date | null, b?: Date | null) =>
  (!a && !b) || (a && b && Math.abs(a.getTime() - b.getTime()) < 60_000);

export async function saveTask(n: NormTask, raw: any) {
  const bucket = bucketFor(n.statusName, n.isClosed);
  const prev = await prisma.task.findUnique({ where: { id: n.id }, select: { bucket: true, zohoStatus: true, dueDate: true, observedDoneAt: true } });
  const done = bucket === "COMPLETED";
  // When a task flips to done between two syncs and Zoho gives no completion time, remember when we saw it
  const observedDoneAt = done ? (prev?.observedDoneAt ?? (prev && prev.bucket !== "COMPLETED" ? new Date() : null)) : null;
  const data = {
    projectId: n.projectId,
    key: n.key,
    name: n.name,
    description: n.description,
    zohoStatus: n.statusName,
    zohoStatusColor: n.statusColor,
    bucket: bucket ?? "READY",
    isClosed: n.isClosed || done,
    blockedType: blockedTypeFor(n.statusName, bucket),
    observedDoneAt,
    startDate: n.startDate ?? null,
    dueDate: n.dueDate ?? null,
    completedAt: n.completedAt ?? null,
    completionPct: n.isClosed ? 100 : n.completionPct,
    loggedHours: n.loggedHours,
    createdAtZoho: n.createdAt ?? null,
    updatedAtZoho: n.updatedAt ?? null,
    createdByName: n.createdBy?.name,
    createdByEmail: n.createdBy?.email,
    tags: n.tags,
    clientFromTag: n.clientFromTag ?? null,
    url: n.url,
    deleted: bucket === null, // only statuses mapped to IGNORE drop out entirely
    raw: raw as Prisma.InputJsonValue,
    syncedAt: new Date(),
  };
  await prisma.task.upsert({ where: { id: n.id }, create: { id: n.id, ...data }, update: data });

  if (prev) {
    if (!sameDay(prev.dueDate, n.dueDate ?? null)) {
      await prisma.dueDateChange.create({
        data: { taskId: n.id, oldDate: prev.dueDate, newDate: n.dueDate ?? null, changedBy: n.modifiedBy ?? null, source: "sync" },
      });
    }
    if (bucket && prev.bucket !== bucket) {
      await prisma.statusChange.create({ data: { taskId: n.id, from: prev.bucket, to: bucket, fromName: prev.zohoStatus, toName: n.statusName } });
    }
  } else if (bucket) {
    await prisma.statusChange.create({ data: { taskId: n.id, from: null, to: bucket, toName: n.statusName, at: n.updatedAt ?? new Date() } });
  }

  // Everyone on the task shows it: Owner(s) and "Assigned To" people, each with their role
  const ownerIds = (await Promise.all(n.owners.map(upsertPerson))).filter(Boolean) as string[];
  const assignedIds = (await Promise.all(n.assignedTo.map(upsertPerson))).filter(Boolean) as string[];
  const roles = new Map<string, "OWNER" | "ASSIGNED" | "BOTH">();
  for (const id of ownerIds) roles.set(id, "OWNER");
  for (const id of assignedIds) roles.set(id, roles.get(id) === "OWNER" ? "BOTH" : "ASSIGNED");
  const userIds = [...roles.keys()];
  await prisma.$transaction([
    prisma.taskAssignee.deleteMany({ where: { taskId: n.id, userId: { notIn: userIds } } }),
    ...[...roles].map(([userId, role]) =>
      prisma.taskAssignee.upsert({ where: { taskId_userId: { taskId: n.id, userId } }, create: { taskId: n.id, userId, role }, update: { role } })
    ),
  ]);
}

let running = false;

/** zohoStatus given to a project that Zoho no longer returns; such projects are hidden everywhere. */
export const REMOVED_FROM_ZOHO = "Removed from Zoho";
export const notRemoved = { OR: [{ zohoStatus: null }, { zohoStatus: { not: REMOVED_FROM_ZOHO } }] };

export async function fullSync(): Promise<string> {
  if (running) return "A sync is already running";
  if (!(await acquireLock("sync"))) return "A sync is already running in another process";
  running = true;
  const log = await prisma.syncLog.create({ data: { kind: "full" } });
  try {
    const portal = await resolvePortalId();
    const rawProjects = await zgetAll(`/api/v3/portal/${portal}/projects`, "projects");
    let taskCount = 0;
    let projectCount = 0;
    const seenTasks = new Set<string>();

    for (const rp of rawProjects) {
      const p = normalizeProject(rp);
      const pdata = {
        name: p.name,
        prefix: p.prefix,
        zohoStatus: p.status,
        active: p.active,
        ownerName: p.owner?.name,
        ownerEmail: p.owner?.email,
        zohoClientName: p.clientName ?? null,
        zohoClientType: p.clientType ?? null,
        url: p.url ?? `${config.zoho.webBase}/portal/${config.zoho.portalName}#zp/projects/${p.id}`,
        raw: rp as Prisma.InputJsonValue,
        ...(hasContractFields(contractFieldsOf(rp)) ? contractFieldsOf(rp) : {}),
      };
      await prisma.project.upsert({ where: { id: p.id }, create: { id: p.id, ...pdata }, update: pdata });
      if (p.owner) await upsertPerson(p.owner);
      if (!p.active) continue;
      projectCount++;

      const rawTasks = await zgetAll(`/api/v3/portal/${portal}/projects/${p.id}/tasks`, "tasks");
      for (const rt of rawTasks) {
        const n = normalizeTask(rt, p.id, config.zoho.portalName);
        await saveTask(n, rt);
        seenTasks.add(n.id);
        taskCount++;
      }
      // Tasks deleted in Zoho disappear from the list → mark them deleted
      await prisma.task.updateMany({
        where: { projectId: p.id, id: { notIn: [...seenTasks] }, deleted: false },
        data: { deleted: true },
      });
    }

    // First ever sync sets the baseline silently; alerts only fire on later changes
    const baseline = !(await getState("alerts.baseline"));
    const scored = await refreshConfidence({ silent: baseline });
    // Only count it as the baseline once tasks actually arrived (an empty first sync doesn't count)
    if (baseline && taskCount > 0) await setState("alerts.baseline", new Date().toISOString());

    // Archived / finished projects: Zoho's v3 list only returns live ones. Read the archived list too
    // (read-only) so the Clients page can show clients we no longer actively work with.
    // Projects deleted in Zoho appear in neither list; remember what Zoho still has so they can be retired below.
    const inZoho = new Set<string>(rawProjects.map((rp: any) => String(rp.id ?? rp.id_string)));
    let archivedRead = false;
    try {
      const seen = new Set(rawProjects.map((rp: any) => String(rp.id ?? rp.id_string)));
      for (let index = 1; index < 2000; index += 100) {
        const json = await zget<any>(`/restapi/portal/${portal}/projects/`, { status: "archived", index, range: 100 });
        const items: any[] = listFrom(json, "projects");
        for (const rp of items) {
          const id = String(rp.id_string ?? rp.id);
          if (id) inZoho.add(id);
          if (!id || seen.has(id)) continue;
          const name = String(rp.name ?? "");
          const data = { name, prefix: rp.key ?? rp.prefix ?? null, zohoStatus: String(rp.status ?? "archived"), active: false, url: `${config.zoho.webBase}/portal/${config.zoho.portalName}#zp/projects/${id}` };
          await prisma.project.upsert({ where: { id }, create: { id, ...data }, update: data });
        }
        if (items.length < 100) break;
      }
      archivedRead = true;
    } catch (e) {
      console.error("[sync] archived projects", String((e as any)?.message ?? e).slice(0, 200));
    }
    // A project Zoho no longer returns at all (deleted, or no longer visible to this connection) is retired:
    // it leaves the Clients page and its tasks leave every number. Only when both lists were read in full,
    // so a failed read never retires anything. If the project comes back in Zoho, the next sync restores it.
    let retired = 0;
    if (archivedRead && rawProjects.length > 0) {
      const r = await prisma.project.updateMany({
        where: { id: { notIn: [...inZoho] }, ...notRemoved },
        data: { active: false, zohoStatus: REMOVED_FROM_ZOHO },
      });
      retired = r.count;
      if (retired) console.log(`[sync] retired ${retired} project(s) no longer in Zoho`);
    }
    // The "Contract & CRM Link" fields (Contract ID etc.). The older REST list carries every custom
    // field, so read it too (read-only) and keep whatever it has.
    let mapped = 0;
    for (const status of ["active", "archived"]) {
      try {
        for (let index = 1; index < 2000; index += 100) {
          const json = await zget<any>(`/restapi/portal/${portal}/projects/`, { status, index, range: 100 });
          const items: any[] = listFrom(json, "projects");
          for (const rp of items) {
            const f = contractFieldsOf(rp);
            if (!hasContractFields(f)) continue;
            const id = String(rp.id_string ?? rp.id);
            const r = await prisma.project.updateMany({ where: { id }, data: f });
            mapped += r.count;
          }
          if (items.length < 100) break;
        }
      } catch (e) {
        console.error("[sync] project contract fields", status, String((e as any)?.message ?? e).slice(0, 200));
      }
    }
    // Contracts and obligations from Zoho Contracts (read-only; at most every 30 minutes)
    const { syncContracts } = await import("../contractSync");
    const contracts = await syncContracts().catch((e) => `contracts: ${String(e?.message ?? e).slice(0, 120)}`);

    const detail = `${projectCount} active projects (of ${rawProjects.length} in Zoho)${retired ? `, ${retired} removed (no longer in Zoho)` : ""}, ${taskCount} tasks, ${scored.alerts} alerts, ${mapped} projects with a Contract ID, ${contracts}`;
    await prisma.syncLog.update({ where: { id: log.id }, data: { ok: true, finishedAt: new Date(), detail } });
    await setState("sync.last_ok", new Date().toISOString());
    return detail;
  } catch (e: any) {
    await prisma.syncLog.update({ where: { id: log.id }, data: { ok: false, finishedAt: new Date(), detail: String(e?.message ?? e) } });
    throw e;
  } finally {
    running = false;
    await releaseLock("sync");
  }
}

/** Called by the webhook: refresh one task straight away. */
export async function syncOneTask(projectId: string, taskId: string): Promise<void> {
  const portal = await resolvePortalId();
  if (!(await prisma.project.findUnique({ where: { id: projectId } }))) {
    const rp = await zget<any>(`/api/v3/portal/${portal}/projects/${projectId}`);
    const p = normalizeProject(listFrom(rp, "projects")[0] ?? rp);
    await prisma.project.create({
      data: { id: p.id, name: p.name, prefix: p.prefix, active: p.active, zohoClientName: p.clientName, zohoClientType: p.clientType, raw: rp },
    });
  }
  try {
    const json = await zget<any>(`/api/v3/portal/${portal}/projects/${projectId}/tasks/${taskId}`);
    const rt = listFrom(json, "tasks")[0] ?? json?.task ?? json;
    await saveTask(normalizeTask(rt, projectId, config.zoho.portalName), rt);
  } catch (e: any) {
    if (/404/.test(String(e?.message))) await prisma.task.updateMany({ where: { id: taskId }, data: { deleted: true } });
    else throw e;
  }
  await refreshConfidence({ taskIds: [taskId] });
  const { runAlerts } = await import("../jobs/alerts");
  await runAlerts().catch((e) => console.error("[cliq] alerts after webhook failed", e));
}
