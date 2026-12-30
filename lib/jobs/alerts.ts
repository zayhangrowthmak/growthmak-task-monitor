// Personal Cliq cards (no shared channel).
//  • Instant: when a deliverable turns Overdue, a red card to its owner. If the task is currently
//    assigned to someone else (sent for review / QA), that person gets a "review needed" card too.
//  • 09:30 IST on working days: one morning card per person with their overdue (red) and
//    at-risk (orange) deliverables, plus anything waiting on their review.
// Owner rule: a task has one owner, who is responsible for finishing it. The owner sends it to a
// higher authority for review by reassigning it; the reviewer reassigns it back after approval.
import type { User } from "@prisma/client";
import { prisma, getState, setState } from "../db";
import { config } from "../config";
import { getSettings } from "../settings";
import { enqueue, cliqAddress, type CliqCard } from "../cliq";
import { monthData, type MonthData, type Row, type FullTask } from "../metrics";
import { currentMonth, fmtDate, IST_OFFSET_MS } from "../time";
import { outsideQuietHours } from "../workdays";
import { STATE_META } from "../status";

export const MORNING = { hour: 9, minute: 30 };
const RED_DOT = "🔴";
const ORANGE_DOT = "🟠";
const thumb = (k: "overdue" | "at-risk") => `${config.appUrl}/cliq/${k}.png`;

type Person = Pick<User, "id" | "name" | "email" | "cliqEmail" | "active">;
type Assignee = { userId: string; role: "OWNER" | "ASSIGNED" | "BOTH"; user: Person };

/** The owner (responsible) and, when different, who the task is with right now (reviewing it). */
export function ownerAndReviewers(t: { assignees: Assignee[] }): { owners: Person[]; reviewers: Person[] } {
  const live = t.assignees.filter((a) => a.user.active);
  const ownerA = live.filter((a) => a.role === "OWNER" || a.role === "BOTH");
  const assignedA = live.filter((a) => a.role === "ASSIGNED" || a.role === "BOTH");
  const owners = (ownerA.length ? ownerA : assignedA).map((a) => a.user);
  const ownerIds = new Set(owners.map((u) => u.id));
  const reviewers = assignedA.map((a) => a.user).filter((u) => !ownerIds.has(u.id));
  return { owners, reviewers };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function buttons(t: FullTask): CliqCard["buttons"] {
  const b: NonNullable<CliqCard["buttons"]> = [];
  if (t.url) b.push({ label: "Open in Zoho", type: "+", action: { type: "open.url", data: { web: t.url } } });
  b.push({ label: "Task Monitor", action: { type: "open.url", data: { web: `${config.appUrl}/tasks/${t.id}` } } });
  return b;
}

/** The instant red card for one task that just turned overdue. */
export function overdueCard(r: Row, forReviewer: boolean, owners: Person[], reviewers: Person[]): CliqCard {
  const t = r.task;
  const late = r.daysLate > 0 ? `${plural(r.daysLate, "day")} late` : "due date passed";
  const fields: Record<string, string>[] = [
    { Client: r.client },
    { Due: fmtDate(t.dueDate ?? r.plannedDue) },
    { Status: t.zohoStatus ?? "—" },
    { Owner: owners.map((u) => u.name).join(", ") || "—" },
  ];
  if (reviewers.length) fields.push({ "With (review)": reviewers.map((u) => u.name).join(", ") });
  if (t.key) fields.push({ Task: t.key });
  return {
    text: forReviewer
      ? `${RED_DOT} *Overdue, waiting on your review:* ${t.name}\nIt's with you now. Approve it and assign it back to the owner, or tell them what to change.`
      : `${RED_DOT} *Overdue:* ${t.name}`,
    card: { title: `Overdue · ${late}`, theme: "modern-inline", thumbnail: thumb("overdue") },
    slides: [{ type: "label", data: fields }],
    buttons: buttons(t),
  };
}

/** Work out each deliverable's state and send the instant overdue card when one turns overdue. */
export async function runAlerts(now = new Date(), opts: { silentBaseline?: boolean } = {}) {
  const s = await getSettings();
  const month = currentMonth(now);
  const d = await monthData(month);
  const existing = new Map((await prisma.cliqMessage.findMany({ where: { month } })).map((m) => [m.taskId, m]));
  const baselineKey = `cliq.v3.baseline.${month}`;
  const silent = opts.silentBaseline ?? !(await getState(baselineKey));
  // Overnight (quiet hours) the 09:30 morning card covers new overdue tasks; no separate card.
  const quiet = outsideQuietHours(now, s.quietStart, s.quietEnd).getTime() > now.getTime();
  let queued = 0;

  for (const r of d.rows) {
    const prev = existing.get(r.task.id);
    const state = r.state;
    if (!prev) {
      await prisma.cliqMessage.create({ data: { taskId: r.task.id, month, lastState: state } });
    } else if (prev.lastState !== state) {
      await prisma.cliqMessage.update({ where: { id: prev.id }, data: { lastState: state } });
    } else continue;
    if (state !== "OVERDUE" || silent || quiet || !s.alertsEnabled) continue;
    // At most one overdue card a day per task (e.g. if the due date flips back and forth)
    const dayKey = `cliq.overdue.${r.task.id}.${istDay(now)}`;
    if (await getState(dayKey)) continue;
    await setState(dayKey, now.toISOString());
    const { owners, reviewers } = ownerAndReviewers(r.task as never);
    if (owners.length) {
      await enqueue({ kind: "overdue", to: owners.map(cliqAddress), card: overdueCard(r, false, owners, reviewers), taskId: r.task.id, month, state, ignoreQuiet: true });
      queued++;
    }
    if (reviewers.length) {
      await enqueue({ kind: "overdue", to: reviewers.map(cliqAddress), card: overdueCard(r, true, owners, reviewers), taskId: r.task.id, month, state, ignoreQuiet: true });
      queued++;
    }
  }
  if (silent) await setState(baselineKey, now.toISOString());
  return { queued, silent };
}

type Item = { task: FullTask; client: string; due: Date | null; days: number };

/** Each person's lists for the morning card. */
export function morningLists(d: MonthData) {
  const by = new Map<string, { user: Person; overdue: Item[]; atRisk: Item[]; review: (Item & { red: boolean })[] }>();
  const slot = (u: Person) => {
    const e = by.get(u.id) ?? { user: u, overdue: [], atRisk: [], review: [] };
    by.set(u.id, e);
    return e;
  };
  const add = (task: FullTask, client: string, kind: "overdue" | "atRisk", days: number) => {
    const { owners, reviewers } = ownerAndReviewers(task as never);
    const item = { task, client, due: task.dueDate, days };
    for (const u of owners) slot(u)[kind].push(item);
    for (const u of reviewers) slot(u).review.push({ ...item, red: kind === "overdue" });
  };
  for (const r of d.rows) {
    if (r.state === "OVERDUE") add(r.task, r.client, "overdue", r.daysLate);
    else if (r.state === "AT_RISK") add(r.task, r.client, "atRisk", 0);
  }
  // Still open from earlier months (not parked in Backlog / Closed): overdue too
  for (const o of d.old) if (!o.decision && o.task.dueDate) add(o.task, o.client, "overdue", o.daysOverdue ?? 0);
  for (const e of by.values()) {
    e.overdue.sort((a, b) => b.days - a.days);
    e.atRisk.sort((a, b) => (a.due?.getTime() ?? 0) - (b.due?.getTime() ?? 0));
    e.review.sort((a, b) => Number(b.red) - Number(a.red) || b.days - a.days);
  }
  return [...by.values()].filter((e) => e.overdue.length || e.atRisk.length || e.review.length);
}

const MAX_ROWS = 8;
const taskCell = (i: Item) => (i.task.url ? `[${i.task.name.slice(0, 70)}](${i.task.url})` : i.task.name.slice(0, 70));

export function morningCard(e: ReturnType<typeof morningLists>[number], now: Date): CliqCard {
  const first = e.user.name.split(/\s+/)[0];
  const parts = [e.overdue.length ? `${RED_DOT} ${e.overdue.length} overdue` : "", e.atRisk.length ? `${ORANGE_DOT} ${e.atRisk.length} at risk` : "", e.review.length ? `${plural(e.review.length, "task")} waiting on your review` : ""].filter(Boolean);
  const slides: NonNullable<CliqCard["slides"]> = [];
  const table = (title: string, items: Item[], dueCol: (i: Item) => string) => {
    slides.push({
      type: "table",
      title: items.length > MAX_ROWS ? `${title} (showing ${MAX_ROWS} of ${items.length})` : title,
      data: { headers: ["Task", "Client", "Due"], rows: items.slice(0, MAX_ROWS).map((i) => ({ Task: taskCell(i), Client: i.client, Due: dueCol(i) })) },
    });
  };
  if (e.overdue.length) table(`${RED_DOT} Overdue (${e.overdue.length})`, e.overdue, (i) => `${fmtDate(i.due)} · ${plural(i.days, "day")} late`);
  if (e.atRisk.length) table(`${ORANGE_DOT} At risk (${e.atRisk.length})`, e.atRisk, (i) => fmtDate(i.due));
  if (e.review.length)
    table(`Waiting on your review (${e.review.length})`, e.review, (i) => `${(i as Item & { red: boolean }).red ? `${RED_DOT} ` : ""}${fmtDate(i.due)}`);
  return {
    text: `Good morning, ${first}. ${parts.join(" · ")}.`,
    card: { title: `Your deliverables · ${fmtDate(now)}`, theme: "modern-inline", thumbnail: thumb(e.overdue.length || e.review.some((r) => r.red) ? "overdue" : "at-risk") },
    slides,
    buttons: [{ label: "Open my board", type: "+", action: { type: "open.url", data: { web: `${config.appUrl}/me` } } }],
  };
}

/** 09:30 IST on working days: one card per person who has something overdue, at risk or to review. */
export async function postMorningCards(now = new Date()) {
  const d = await monthData(currentMonth(now));
  let n = 0;
  for (const e of morningLists(d)) {
    await enqueue({ kind: "morning", to: [cliqAddress(e.user)], card: morningCard(e, now), ignoreQuiet: true });
    n++;
  }
  return n;
}

const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
const istParts = (d: Date) => {
  const x = new Date(d.getTime() + IST_OFFSET_MS);
  return { dow: x.getUTCDay(), minutes: x.getUTCHours() * 60 + x.getUTCMinutes() };
};

/** Called every minute by the scheduler. */
export async function cliqScheduleTick(now = new Date()) {
  const s = await getSettings();
  if (!s.alertsEnabled) return;
  const { dow, minutes } = istParts(now);
  if (!s.workingDays.includes(dow) || minutes < MORNING.hour * 60 + MORNING.minute) return;
  const key = `cliq.once.morning.${istDay(now)}`;
  if (await getState(key)) return;
  await setState(key, now.toISOString());
  await postMorningCards(now);
}

export { STATE_META };
export type { MonthData };
