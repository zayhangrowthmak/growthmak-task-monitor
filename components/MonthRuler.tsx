// The month, measured: every calendar day is a tick, every deliverable due that month sits on its
// due day as a small square, and a blue rule marks today. Server-rendered; hover shows the task.
import type { Row } from "@/lib/metrics";
import { IST_OFFSET_MS, monthRange } from "@/lib/time";

type Mark = { id: string; day: number; kind: "done" | "late" | "overdue" | "risk" | "open"; title: string };

const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).getUTCDate();

const FILL: Record<Mark["kind"], string> = {
  done: "rgb(var(--brand))",
  late: "rgb(var(--brand) / .45)",
  overdue: "#d03b3b",
  risk: "#f07b16",
  open: "transparent",
};
const LABEL: Record<Mark["kind"], string> = { done: "Delivered", late: "Delivered late", overdue: "Overdue", risk: "At risk", open: "Still to come" };

export function MonthRuler({ month, rows, live, workingDays }: { month: string; rows: Row[]; live: boolean; workingDays: number[] }) {
  const { start, end } = monthRange(month);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  const today = live ? istDay(new Date()) : null;
  const marks: Mark[] = [];
  for (const r of rows) {
    const due = r.plannedDue ?? r.task.dueDate;
    if (!due || due < start || due >= end) continue;
    const kind: Mark["kind"] = r.done ? (r.onTime === false ? "late" : "done") : r.state === "OVERDUE" ? "overdue" : r.state === "AT_RISK" ? "risk" : "open";
    marks.push({ id: r.task.id, day: istDay(due), kind, title: `${r.task.name} · ${r.client} · ${LABEL[kind]}` });
  }
  const order: Mark["kind"][] = ["done", "late", "overdue", "risk", "open"];
  const byDay = new Map<number, Mark[]>();
  for (const m of marks) byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
  for (const list of byDay.values()) list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const tallest = Math.max(4, ...[...byDay.values()].map((l) => l.length));
  const counts = order.map((k) => ({ k, n: marks.filter((m) => m.kind === k).length })).filter((c) => c.n > 0);
  const dow = (day: number) => new Date(start.getTime() + (day - 1) * 86_400_000 + 12 * 3_600_000).getUTCDay();

  return (
    <figure className="min-w-0" aria-label={`Deliverables placed on their due day across ${days} days${today ? `; today is day ${today}` : ""}`}>
      <div className="scroll-x no-scrollbar pt-6">
        <div className="relative" style={{ ["--cols" as string]: days }}>
          {/* stacked squares, one column per day */}
          <div className="grid items-end gap-x-[2px] sm:gap-x-[3px]" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))`, height: `${tallest * 12 + 4}px` }}>
            {Array.from({ length: days }, (_, i) => {
              const list = byDay.get(i + 1) ?? [];
              return (
                <div key={i} className="flex flex-col-reverse items-center gap-[2px]">
                  {list.map((m) => (
                    <a
                      key={m.id}
                      href={`/tasks/${m.id}`}
                      title={m.title}
                      aria-label={m.title}
                      className="block h-[10px] w-full max-w-[14px] rounded-[2px] outline-offset-1 transition-transform duration-150 hover:scale-y-125"
                      style={{ background: FILL[m.kind], boxShadow: m.kind === "open" ? "inset 0 0 0 1.25px rgb(var(--ink-3))" : undefined }}
                    />
                  ))}
                </div>
              );
            })}
          </div>
          {/* the scale */}
          <div className="mt-2 grid border-t border-ink/80 pt-1" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>
            {Array.from({ length: days }, (_, i) => {
              const off = !workingDays.includes(dow(i + 1));
              const major = i === 0 || (i + 1) % 5 === 0;
              return (
                <div key={i} className="relative flex flex-col items-center">
                  <span aria-hidden className="flex h-2 items-start"><span className={`block w-px ${major ? "h-2 bg-ink/70" : "h-1 bg-ink/30"}`} /></span>
                  <span className={`num mt-1 text-[10px] leading-none ${!major && i + 1 !== today ? "max-sm:invisible " : ""}${i + 1 === today ? "font-medium text-brand" : off ? "text-ink-3/50" : major ? "text-ink-2" : "text-ink-3"}`}>{i + 1}</span>
                </div>
              );
            })}
          </div>
          {today && (
            <div aria-hidden className="pointer-events-none absolute top-0" style={{ left: `calc(${((today - 0.5) / days) * 100}% - 1px)`, height: `${tallest * 12 + 12}px` }}>
              <div className="h-full w-[2px] bg-brand" />
              <span className="num absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-brand">Today</span>
            </div>
          )}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
        {counts.map(({ k, n }) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: FILL[k], boxShadow: k === "open" ? "inset 0 0 0 1.25px rgb(var(--ink-3))" : undefined }} />
            <span className="num">{n}</span> {LABEL[k].toLowerCase()}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
