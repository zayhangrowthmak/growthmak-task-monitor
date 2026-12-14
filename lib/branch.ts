// Data for the contract branch view: contract → service orders → obligations → parent task → subtasks.
// Read-only: contracts come from lib/contractStore (mapped to projects by Contract ID); tasks from the
// dashboard's copy of Zoho Projects; subtasks are read from Zoho Projects on demand.
// An obligation's task is the one whose description carries the Flow's tag
// [OBL:{contract apiName}/{obligation apiName}] (#N for each month of a recurring one); older tasks
// without a tag are matched by name.
import { prisma } from "./db";
import { config } from "./config";
import { contractUrl, type Obligation } from "./contracts";
import { contractBook, type MappedContract } from "./contractStore";
import { normalizeTask, type NormTask } from "./zoho/normalize";
import { zget, resolvePortalId, listFrom } from "./zoho/client";

export type TaskLite = {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  status: string;
  closed: boolean;
  owners: string[];
  assignees: string[];
  start: string | null; // ISO
  due: string | null; // ISO
  pct: number;
  url: string | null;
};
export type BranchObligation = Obligation & {
  id: string;
  zohoUrl: string;
  task: TaskLite | null;
  linkedBy: "tag" | "name" | null; // how the task was found
  monthly: number; // recurring: how many monthly tasks exist
};
export type BranchContract = {
  slug: string;
  id: string;
  title: string;
  type: string;
  status: string;
  counterparty: string;
  owner: string;
  createdOn: string;
  amount: string | null;
  url: string;
  obligations: BranchObligation[];
};
export type BranchTree = { client: string; root: BranchContract; orders: BranchContract[]; mappedBy: MappedContract["matchedBy"]; source: "zoho" | "snapshot" };

const STOP = new Set(["and", "the", "for", "with", "per", "one", "setup", "set", "up", "of", "to", "a", "an", "in", "on", "month", "campaign", "campaigns", "service", "services"]);
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));

/** How well a task name matches an obligation title (0–1). Until contracts are mapped to tasks. */
export function matchScore(obligation: string, task: string) {
  const a = words(obligation);
  const b = new Set(words(task));
  if (!a.length || !b.size) return 0;
  const hit = a.filter((w) => b.has(w) || [...b].some((x) => x.length > 3 && (x.startsWith(w) || w.startsWith(x)))).length;
  return hit / a.length;
}

type DbTask = Awaited<ReturnType<typeof tasksIn>>[number];
async function tasksIn(projectIds: string[]) {
  if (!projectIds.length) return [];
  return prisma.task.findMany({
    where: { deleted: false, projectId: { in: projectIds } },
    include: { project: true, assignees: { include: { user: true } } },
    orderBy: [{ dueDate: "desc" }],
  });
}

function lite(t: DbTask): TaskLite {
  const raw: any = t.raw ?? {};
  return {
    id: t.id,
    key: t.key,
    name: t.name,
    description: t.description?.replace(/\s*\[OBL:[^\]]+\]/gi, "").trim() || null, // the Flow's machine tag isn't for people
    status: t.zohoStatus,
    closed: t.isClosed,
    owners: t.assignees.filter((a) => a.role !== "ASSIGNED").map((a) => a.user.name),
    assignees: t.assignees.filter((a) => a.role !== "OWNER").map((a) => a.user.name),
    start: t.startDate?.toISOString() ?? null,
    due: t.dueDate?.toISOString() ?? null,
    pct: t.completionPct,
    url: t.url ?? raw?.link?.web?.url ?? null,
  };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Tasks carrying an obligation's tag, newest month first. */
export function taggedTasks<T extends { description: string | null; isClosed: boolean }>(tasks: T[], contractApi: string, obligationApi: string): T[] {
  const re = new RegExp(`\\[OBL:${esc(contractApi)}/${esc(obligationApi)}(?:#(\\d+))?\\]`, "i");
  const no = (t: T) => Number(t.description?.match(re)?.[1] ?? 0);
  return tasks.filter((t) => t.description && re.test(t.description)).sort((a, b) => no(b) - no(a) || Number(a.isClosed) - Number(b.isClosed));
}

function toBranch(c: MappedContract, tasks: DbTask[], used: Set<string>): BranchContract {
  return {
    slug: c.slug,
    id: c.id,
    title: c.title,
    type: c.type,
    status: c.status,
    counterparty: c.counterparty,
    owner: c.owner,
    createdOn: c.createdOn,
    amount: c.amount ?? null,
    url: contractUrl(c),
    obligations: c.obligations.map((o, i) => {
      const apiName = (o as { apiName?: string }).apiName;
      const tagged = apiName ? taggedTasks(tasks, c.slug, apiName) : [];
      if (tagged.length) {
        tagged.forEach((t) => used.add(t.id));
        return { ...o, id: `${c.slug}#${i}`, zohoUrl: contractUrl(c, "obligations"), task: lite(tagged[0]), linkedBy: "tag" as const, monthly: o.recurrence === "Recurring" ? tagged.length : 0 };
      }
      // Older tasks (made before the Flow tagged them): best name match
      let best: DbTask | null = null;
      let bestScore = 0;
      for (const t of tasks) {
        if (used.has(t.id) || /\[OBL:/i.test(t.description ?? "")) continue;
        const sc = matchScore(o.title, t.name) + (t.isClosed ? 0 : 0.01);
        if (sc > bestScore) [best, bestScore] = [t, sc];
      }
      const ok = best && bestScore >= 0.6 ? best : null;
      if (ok) used.add(ok.id);
      return { ...o, id: `${c.slug}#${i}`, zohoUrl: contractUrl(c, "obligations"), task: ok ? lite(ok) : null, linkedBy: ok ? ("name" as const) : null, monthly: 0 };
    }),
  };
}

export async function contractTree(slug: string): Promise<BranchTree | null> {
  const book = await contractBook();
  const picked = book.contracts.find((c) => c.slug === slug);
  if (!picked) return null;
  // The root is the Service Agreement; its Service Orders hang off it
  const master = picked.isOrder && picked.masterApiName ? book.contracts.find((c) => c.slug === picked.masterApiName) : null;
  const sameClient = (c: MappedContract) =>
    c.slug !== picked.slug && (picked.clientName ? c.clientName === picked.clientName : c.counterparty.toLowerCase() === picked.counterparty.toLowerCase());
  const family = [picked, ...book.contracts.filter(sameClient)];
  const root = master ?? (picked.isOrder ? family.find((c) => !c.isOrder) ?? picked : picked);
  const orders = family.filter((c) => c !== root && c.isOrder && (!c.masterApiName || c.masterApiName === root.slug));
  const tasks = await tasksIn([...new Set([root, ...orders].flatMap((c) => c.projectIds))]);
  const used = new Set<string>();
  return {
    client: root.clientName ?? root.counterparty,
    root: toBranch(root, tasks, used),
    orders: orders.map((c) => toBranch(c, tasks, used)),
    mappedBy: root.matchedBy,
    source: book.source,
  };
}

// ---- Subtasks (child task cards), read from Zoho on demand and cached for a few minutes ----

const cache = new Map<string, { at: number; v: TaskLite[] }>();
const TTL = 5 * 60_000;

function liteFromNorm(n: NormTask): TaskLite {
  return {
    id: n.id,
    key: n.key ?? null,
    name: n.name,
    description: n.description ?? null,
    status: n.statusName,
    closed: n.isClosed,
    owners: n.owners.map((p) => p.name).filter(Boolean) as string[],
    assignees: n.assignedTo.map((p) => p.name).filter(Boolean) as string[],
    start: n.startDate?.toISOString() ?? null,
    due: n.dueDate?.toISOString() ?? null,
    pct: n.completionPct,
    url: n.url ?? null,
  };
}

export async function subtasksOf(taskId: string): Promise<TaskLite[]> {
  const hit = cache.get(taskId);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const t = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true, projectId: true, name: true, startDate: true, dueDate: true } });
  if (!t) return [];
  let out: TaskLite[];
  if (config.demoMode) {
    // Demo data has no Zoho connection: show believable sample subtasks so the view can be reviewed
    const names = ["Brief and requirements", "Design draft", "Build and QA", "Client review and launch"];
    const start = t.startDate ?? new Date();
    out = names.map((name, i) => ({
      id: `${t.id}-s${i}`,
      key: null,
      name,
      description: `Sample subtask of "${t.name}" (demo data).`,
      status: i === 0 ? "Completed" : i === 1 ? "In Progress" : "Open",
      closed: i === 0,
      owners: ["Sandeep"],
      assignees: [["Manaf", "Vahid", "Diya", "Sreedharan"][i]!],
      start: new Date(start.getTime() + i * 3 * 86_400_000).toISOString(),
      due: new Date(start.getTime() + (i + 1) * 3 * 86_400_000).toISOString(),
      pct: i === 0 ? 100 : i === 1 ? 50 : 0,
      url: null,
    }));
  } else {
    const portal = await resolvePortalId();
    // Read-only. The v3 endpoint first; the older REST endpoint if v3 refuses (some portals differ).
    let rows: any[] = [];
    let firstErr: unknown = null;
    for (const [path, params] of [
      [`/api/v3/portal/${portal}/projects/${t.projectId}/tasks/${t.id}/subtasks`, { page: 1, per_page: 100 }],
      [`/restapi/portal/${portal}/projects/${t.projectId}/tasks/${t.id}/subtasks/`, { index: 1, range: 100 }],
    ] as [string, Record<string, number>][]) {
      try {
        const json = await zget<any>(path, params);
        const r = json?.tasks ?? json?.subtasks ?? listFrom(json, "tasks");
        rows = Array.isArray(r) ? r : [];
        firstErr = null;
        break;
      } catch (e) {
        const msg = String((e as Error)?.message ?? e);
        // Zoho answers "no subtasks" with an error on some portals: that is simply an empty list
        if (/\b(404|204)\b|no (sub)?tasks|not found/i.test(msg) && !/invalid oauth|scope/i.test(msg)) { rows = []; firstErr = null; break; }
        firstErr ??= e;
      }
    }
    if (firstErr) throw firstErr;
    out = rows.map((r: any) => {
      try {
        return liteFromNorm(normalizeTask(r, t.projectId, config.zoho.portalName));
      } catch {
        return {
          id: String(r.id ?? r.id_string ?? r.key), key: r.prefix ?? r.key ?? null, name: String(r.name ?? "Subtask"), description: r.description ?? null,
          status: r.status?.name ?? "Open", closed: Boolean(r.status?.is_closed_type ?? r.completed), owners: [], assignees: [],
          start: null, due: null, pct: Number(r.percent_complete ?? 0) || 0, url: r.link?.web?.url ?? null,
        } satisfies TaskLite;
      }
    });
  }
  cache.set(taskId, { at: Date.now(), v: out });
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return out;
}
