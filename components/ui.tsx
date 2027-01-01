import type { Pct } from "@/lib/metrics";
import { STATE_META, USER_CONFIDENCE, type TaskState } from "@/lib/status";
import { Icon, STATE_ICON } from "./Icon";
import { CountUp } from "./Viz";
import Link from "next/link";
import type { Confidence, StatusBucket } from "@prisma/client";
import { CONFIDENCE_META, BUCKET_COLOR, bucketLabel } from "@/lib/status";

export function ConfidencePill({ level, title }: { level: Confidence; title?: string | null }) {
  const m = CONFIDENCE_META[level];
  return (
    <span
      title={title ?? undefined}
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-2"
    >
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: level === "AT_RISK" ? "#f07b16" : "rgb(var(--ink-3))" }} />
      {m.label}
    </span>
  );
}

export function StatusTag({ bucket }: { bucket: StatusBucket }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2 whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ background: BUCKET_COLOR[bucket] }} aria-hidden />
      {bucketLabel(bucket)}
    </span>
  );
}

export function ClientTypeBadge({ type }: { type: "CLIENT" | "INTERNAL" }) {
  return (
    type === "INTERNAL" ? <span className="text-xs text-ink-3">Internal</span> : null
  );
}

/** Stock-ticker style KPI tile: big %, a count line, and the move vs last month. */
export function Kpi({
  label,
  value,
  sub,
  delta,
  goodWhenUp = true,
  unit = "pts",
  vs = "vs last month",
  small = false,
  title,
  viz,
  icon,
  tone = "brand",
}: {
  label: string;
  value: string;
  sub?: string;
  delta?: number | null;
  goodWhenUp?: boolean;
  unit?: string;
  vs?: string;
  small?: boolean; // below 5 tasks: grey the value and say so
  title?: string;
  viz?: React.ReactNode; // a meter or split bar under the figure
  icon?: import("./Icon").IconName;
  tone?: "brand" | "teal" | "warn" | "crit";
}) {
  let deltaEl = <span className="text-ink-3">no comparison</span>;
  if (delta !== undefined && delta !== null) {
    const d = Math.round(delta * 10) / 10;
    if (Math.abs(d) < 0.1) deltaEl = <span className="text-ink-3">— flat {vs}</span>;
    else {
      const good = d > 0 === goodWhenUp;
      deltaEl = (
        <span className={good ? "text-ink" : "text-ink-2"}>
          <Icon name={d > 0 ? "up" : "down"} size={12} className="mr-0.5 inline -mt-0.5" label={good ? "better" : "worse"} />{Math.abs(d)} {unit} <span className="text-ink-3">{vs}</span>
        </span>
      );
    }
  }
  return (
    <div className="flex min-w-0 flex-col border-t border-ink/80 pt-3" title={title}>
      <div className="text-sm text-ink-2">{label}</div>
      <div className={`mt-4 text-[40px] font-medium leading-none tracking-[-0.035em] num ${small ? "text-ink-3" : ""}`}>{figure(value)}</div>
      {sub && <div className="mt-2 text-xs text-ink-3 num">{sub}{small ? " · small sample" : ""}</div>}
      <div className="mt-auto pt-3 text-xs num">{deltaEl}</div>
    </div>
  );
}

/** "16%", "11" or "7% / 50%": each whole number counts up; anything else prints as is. */
function figure(value: string) {
  const parts = value.split(/(\d+%?)/);
  if (parts.length === 1) return value;
  return parts.map((p, i) => {
    const m = /^(\d+)(%?)$/.exec(p);
    return m ? <CountUp key={i} value={Number(m[1])} suffix={m[2]} /> : <span key={i}>{p}</span>;
  });
}

export function Bar({ value, color = "rgb(var(--brand))", delay = 0 }: { value: number; color?: string; delay?: number }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }} role="img" aria-label={`${Math.round(v)}%`}>
      {v > 0 && <div className="grow h-full rounded-full" style={{ width: `${v}%`, background: color, ["--d" as string]: `${delay}ms` }} />}
    </div>
  );
}

export function SectionTitle({ children, right, icon }: { children: React.ReactNode; right?: React.ReactNode; icon?: import("./Icon").IconName }) {
  return (
    <div className="mb-4 mt-14 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t-2 border-ink pt-3">
      <h2 className="text-lg font-medium tracking-[-0.01em]">
        {children}
      </h2>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card p-8 text-center text-sm text-ink-2">{children}</div>;
}

export const pctText = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n}%`);

export function NavLink({ href, active, children }: { href: string; active?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={`rounded-lg px-3 py-1.5 text-sm ${active ? "bg-field text-ink shadow-[inset_0_0_0_1px_rgb(var(--line))]" : "text-ink-2 hover:text-ink"}`}>
      {children}
    </Link>
  );
}



/** "62% (18/29)". Greyed with a hint below 5 tasks. Never a bare percentage. */
export function PctText({ p, className = "" }: { p: Pct; className?: string }) {
  if (p.value === null) return <span className={`text-ink-3 ${className}`}>—</span>;
  return (
    <span className={`num ${p.small ? "text-ink-3" : ""} ${className}`} title={p.small ? "Small sample (fewer than 5 tasks)" : undefined}>
      {p.value}% <span className="text-ink-3">({p.n}/{p.d})</span>
    </span>
  );
}
export const pctBig = (p: Pct) => (p.value === null ? "—" : `${Math.round(p.value)}%`);
export const pctSub = (p: Pct) => `${p.n} of ${p.d}`;

export function StatePill({ state, title }: { state: TaskState; title?: string }) {
  const m = STATE_META[state];
  return (
    <span title={title} className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-2">
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: stateDot(state) }} />
      {m.label}
    </span>
  );
}

/** Status colours: green delivered, light blue delivered late, blue in progress, red overdue, orange at risk, grey open. */
export const stateDot = (s: TaskState) =>
  s === "OVERDUE" ? "var(--st-overdue)" : s === "AT_RISK" ? "var(--st-risk)" : s === "DONE" ? "var(--st-done)" : s === "DONE_LATE" ? "var(--st-late)" : s === "ON_TRACK" || s === "TIGHT" ? "var(--st-go)" : "var(--st-open)";

/** Delivery progress colour: under 30% red, 30–69% blue, 70% and up green. */
export const deliveryColor = (v: number | null, small = false) =>
  small || v === null ? "rgb(var(--ink-3))" : v < 30 ? "var(--st-overdue)" : v < 70 ? "var(--st-go)" : "var(--st-done)";

export function ConfPill({ value }: { value: number | null | undefined }) {
  if (!value) return <span className="text-[11px] text-ink-3 whitespace-nowrap">conf. not set</span>;
  const m = USER_CONFIDENCE[value];
  return (
    <span className="whitespace-nowrap text-xs text-ink-3" title="Confidence set by the assignee">
      Confidence {m.label}
    </span>
  );
}


/** Card header: the title and an optional note on the right. (icon/tone kept for callers, not drawn) */
export function CardTitle({ icon, children, note, tone = "brand" }: { icon: import("./Icon").IconName; children: React.ReactNode; note?: React.ReactNode; tone?: "brand" | "teal" | "warn" | "crit" }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 className="text-sm font-medium">{children}</h2>
      {note && <span className="text-xs text-ink-3">{note}</span>}
    </div>
  );
}
