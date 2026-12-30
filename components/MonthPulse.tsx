// The month at a glance, built for the morning check:
//  left   — how we are doing on what was due so far (not a straight-line guess across the month)
//  middle — what needs action: overdue, at risk, due in the next two working days
//  right  — the month by week, one horizontal bar per week, so a month-end crunch reads as a long bar
import type { Row } from "@/lib/metrics";
import { endOfIstDay, monthLabel } from "@/lib/time";
import { weeksOfMonth, workingDaysUntil } from "@/lib/workdays";
import { CountUp } from "./Viz";

type K = "done" | "late" | "overdue" | "risk" | "open";
const FILL: Record<K, string> = {
  done: "rgb(var(--brand))",
  late: "rgb(var(--brand) / .4)",
  overdue: "#d03b3b",
  risk: "#f07b16",
  open: "rgb(var(--ink) / .14)",
};
const NAME: Record<K, string> = { done: "Delivered", late: "Delivered late", overdue: "Overdue", risk: "At risk", open: "Open" };
const kindOf = (r: Row): K => (r.done ? (r.onTime === false ? "late" : "done") : r.state === "OVERDUE" ? "overdue" : r.state === "AT_RISK" ? "risk" : "open");

export function MonthPulse({ month, rows, live, workingDays, attentionHref, who = "the team" }: { month: string; rows: Row[]; live: boolean; workingDays: number[]; attentionHref: string; who?: string }) {
  const now = new Date();
  const todayEnd = endOfIstDay(now);
  const due = (r: Row) => r.plannedDue ?? r.task.dueDate;
  const soFar = live ? rows.filter((r) => { const d = due(r); return d && d <= todayEnd; }) : rows;
  const doneSoFar = soFar.filter((r) => r.done).length;
  const pct = soFar.length ? Math.round((doneSoFar / soFar.length) * 100) : 0;
  const totalDone = rows.filter((r) => r.done).length;
  const overdue = rows.filter((r) => kindOf(r) === "overdue").length;
  const risk = rows.filter((r) => kindOf(r) === "risk").length;
  const soon = live
    ? rows.filter((r) => { const d = due(r); return !r.done && kindOf(r) === "open" && d && d > todayEnd && workingDaysUntil(now, d, workingDays) <= 2; }).length
    : 0;

  const weeks = weeksOfMonth(month).map((w) => {
    const list = rows.filter((r) => { const d = due(r); return d && d >= w.start && d < w.end; });
    const parts = (["done", "late", "overdue", "risk", "open"] as K[]).map((k) => ({ k, n: list.filter((r) => kindOf(r) === k).length }));
    return { ...w, total: list.length, parts, current: live && now >= w.start && now < w.end };
  });
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const mon = monthLabel(month).split(" ")[0].slice(0, 3);

  return (
    <section aria-label="Month at a glance" className="mt-8 grid gap-x-12 gap-y-8 border-t-2 border-ink pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      {/* how we're doing, and what needs action */}
      <div className="flex flex-col">
        <div className="text-sm text-ink-2">{live ? "Delivered of what was due so far" : "Delivered this month"}</div>
        <div className="mt-2 flex items-baseline gap-3">
          <CountUp value={pct} suffix="%" className="text-[64px] font-medium leading-[0.9] tracking-[-0.04em]" />
          <span className="num text-sm text-ink-2">{doneSoFar} of {soFar.length}</span>
        </div>
        <p className="num mt-3 text-sm text-ink-3">
          {live && soFar.length < rows.length ? `${totalDone} of ${rows.length} across the month · ${rows.length - soFar.length} not due yet` : `${rows.length - totalDone} not delivered`}
        </p>

        <div className="mt-auto grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line pt-0 max-lg:mt-6 lg:mt-8">
          {[
            { n: overdue, label: "Overdue", dot: "#d03b3b", hint: `${who === "the team" ? "Past due and not done" : `${who}'s, past due`}` },
            { n: risk, label: "At risk", dot: "#f07b16", hint: "Due within a working day, or flagged" },
            { n: soon, label: "Due in 2 days", dot: "rgb(var(--ink-3))", hint: "Open, not yet at risk" },
          ].map((c) => (
            <a key={c.label} href={attentionHref} className="group bg-surface px-4 py-3 transition-colors hover:bg-plane" title={c.hint}>
              <div className="flex items-center gap-1.5 text-xs text-ink-2">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: c.dot }} />{c.label}
              </div>
              <div className={`num mt-1.5 text-[28px] font-medium leading-none tracking-[-0.03em] ${c.n ? "" : "text-ink-3"}`}>{c.n}</div>
            </a>
          ))}
        </div>
      </div>

      {/* the month by week */}
      <div className="min-w-0">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-ink-2">Due by week</span>
          <span className="num text-xs text-ink-3">{rows.length} deliverables</span>
        </div>
        <ol className="mt-4 space-y-2.5">
          {weeks.map((w) => (
            <li key={w.label} className="grid grid-cols-[72px_minmax(0,1fr)_40px] items-center gap-3">
              <span className={`num text-[13px] ${w.current ? "font-medium text-brand" : "text-ink-2"}`}>
                {w.label} {mon}{w.current ? <span className="sr-only"> (this week)</span> : null}
              </span>
              <span className="relative block h-7">
                {w.total ? (
                  <span className="pulse-bar flex h-full gap-[2px]" style={{ width: `${Math.max(4, (w.total / max) * 100)}%` }} role="img" aria-label={w.parts.filter((p) => p.n).map((p) => `${p.n} ${NAME[p.k].toLowerCase()}`).join(", ")}>
                    {w.parts.filter((p) => p.n).map((p, i, a) => (
                      <span
                        key={p.k}
                        title={`${p.n} ${NAME[p.k].toLowerCase()}`}
                        className={`block h-full ${i === 0 ? "rounded-l-[4px]" : ""} ${i === a.length - 1 ? "rounded-r-[4px]" : ""}`}
                        style={{ flex: p.n, background: FILL[p.k], ["--d" as string]: `${80 + i * 40}ms` }}
                      />
                    ))}
                  </span>
                ) : (
                  <span className="flex h-full items-center text-xs text-ink-3">Nothing due</span>
                )}
              </span>
              <span className={`num text-right text-[13px] ${w.total ? "text-ink" : "text-ink-3"}`}>{w.total}</span>
            </li>
          ))}
        </ol>
        <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-2">
          {(["done", "late", "overdue", "risk", "open"] as K[]).map((k) => {
            const n = rows.filter((r) => kindOf(r) === k).length;
            return n ? (
              <li key={k} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: FILL[k] }} />
                <span className="num text-ink">{n}</span> {NAME[k].toLowerCase()}
              </li>
            ) : null;
          })}
        </ul>
      </div>
    </section>
  );
}
