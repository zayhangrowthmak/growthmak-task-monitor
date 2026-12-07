// Data for the contract branch view: contract → service orders → obligations → parent task → subtasks.
// Read-only: contracts come from lib/contracts (snapshot of Zoho Contracts); tasks from the dashboard's
// copy of Zoho Projects; subtasks are read from Zoho Projects on demand.
import { prisma } from "./db";
import { config } from "./config";
import { clientOf } from "./clients";
import { CONTRACTS, contractUrl, type Contract, type Obligation } from "./contracts";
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
export type BranchObligation = Obligation & { id: string; zohoUrl: string; task: TaskLite | null };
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
export type BranchTree = { client: string; root: BranchContract; orders: BranchContract[] };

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

type DbTask = Awaited<ReturnType<typeof tasksFor>>[number];
async function tasksFor(contract: Contract) {
  const tasks = await prisma.task.findMany({
    where: { deleted: false },
    include: { project: true, assignees: { include: { user: true } } },
    orderBy: [{ dueDate: "desc" }],
  });
  return tasks.filter((t) => contract.match.test(clientOf(t, t.project).name) || contract.match.test(t.project.name));
}

function lite(t: DbTask): TaskLite {
  const raw: any = t.raw ?? {};
  return {
    id: t.id,
    key: t.key,
    name: t.name,
    description: t.description,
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

function toBranch(c: Contract, tasks: DbTask[]): BranchContract {
  const used = new Set<string>();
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
      let best: DbTask | null = null;
      let bestScore = 0;
      for (const t of tasks) {
        if (used.has(t.id)) continue;
        const s = matchScore(o.title, t.name) + (t.isClosed ? 0 : 0.01);
        if (s > bestScore) [best, bestScore] = [t, s];
      }
      const ok = best && bestScore >= 0.6 ? best : null;
      if (ok) used.add(ok.id);
      return { ...o, id: `${c.slug}#${i}`, zohoUrl: contractUrl(c, "obligations"), task: ok ? lite(ok) : null };
    }),
  };
}

export async function contractTree(slug: string): Promise<BranchTree | null> {
  const picked = CONTRACTS.find((c) => c.slug === slug);
  if (!picked) return null;
  // The client's contracts: the master agreement is the root, service orders hang off it
  const family = CONTRACTS.filter((c) => c.match.source === picked.match.source);
  const root = family.find((c) => /agreement/i.test(c.type)) ?? picked;
  const orders = family.filter((c) => c !== root);
  const tasks = await tasksFor(root);
  return { client: root.counterparty, root: toBranch(root, tasks), orders: orders.map((c) => toBranch(c, tasks)) };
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
    const json = await zget<any>(`/api/v3/portal/${portal}/projects/${t.projectId}/tasks/${t.id}/subtasks`, { page: 1, per_page: 100 });
    const rows = json?.tasks ?? json?.subtasks ?? listFrom(json, "tasks");
    out = (Array.isArray(rows) ? rows : []).map((r: any) => liteFromNorm(normalizeTask(r, t.projectId, config.zoho.portalName)));
  }
  cache.set(taskId, { at: Date.now(), v: out });
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return out;
}
