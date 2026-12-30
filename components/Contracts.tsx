/* eslint-disable @next/next/no-img-element */
// Contract visuals for the Clients page: a small "page" of the contract that opens it in Zoho Contracts,
// and the list of obligations under it. Read-only.
import { Icon, type IconName } from "./Icon";
import { logoFor } from "@/lib/logos";
import { contractUrl, obligationSummary, parseZohoDate, type Contract, type Obligation } from "@/lib/contracts";

const STATUS_STAMP: Record<string, string> = {
  ACTIVE: "text-[#0a7d0a] border-[#0a7d0a]",
  DRAFT: "text-[#b26a00] border-[#b26a00]",
  "DRAFT COMPLETED": "text-[#245fae] border-[#245fae]",
};
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** A small, paper-like first page of the contract. Opens its contract map; "Open in Zoho" opens Zoho Contracts. */
export function ContractPage({ c, size = "md" }: { c: Contract; size?: "sm" | "md" }) {
  const w = size === "sm" ? "w-[104px]" : "w-[132px]";
  const s = obligationSummary(c);
  return (
    <div className={`${w} shrink-0`}>
      <a href={`/clients/contracts/${c.slug}`} title={`Open the contract map for "${c.title}"`} className="group relative block focus-visible:outline-none">
        {/* paper stack */}
        <span aria-hidden className="absolute inset-0 translate-x-1 translate-y-1 rounded-[6px] bg-white/60 shadow-sm ring-1 ring-black/5 dark:bg-white/20" />
        <span className="relative flex aspect-[1/1.414] flex-col overflow-hidden rounded-[6px] bg-white text-[#1f2430] shadow-md ring-1 ring-black/10 transition group-hover:-translate-y-0.5 group-hover:shadow-lg group-focus-visible:ring-2 group-focus-visible:ring-brand">
          <span className="h-1.5 w-full bg-[#7cc4f0]" aria-hidden />
          <span className="flex items-center justify-between px-2 pt-1.5">
            <img src="/logo-mark.png" alt="" className="h-3.5 w-auto opacity-80" />
            <span className={`rotate-[-6deg] rounded-[3px] border px-1 text-[6.5px] font-bold uppercase tracking-wide ${STATUS_STAMP[c.status] ?? "text-[#555] border-[#555]"}`}>{c.status === "DRAFT COMPLETED" ? "Draft ready" : titleCase(c.status)}</span>
          </span>
          <span className="px-2 pt-1.5 text-[8.5px] font-bold leading-tight line-clamp-3">{c.title}</span>
          <span className="px-2 pt-0.5 text-[6.5px] text-[#6b7280]">{c.type} · {c.createdOn}</span>
          <span className="mt-1.5 space-y-[3px] px-2" aria-hidden>
            {[92, 100, 84, 96, 70, 88, 60].map((x, i) => <span key={i} className="block h-[2px] rounded bg-[#e3e6ec]" style={{ width: `${x}%` }} />)}
          </span>
          <span className="mt-auto flex items-center justify-between border-t border-[#eef0f3] px-2 py-1 text-[6.5px] text-[#6b7280]">
            <span>{s.total} obligation{s.total === 1 ? "" : "s"}</span>
            <span className="font-mono">…{c.id.slice(-5)}</span>
          </span>
        </span>
      </a>
      <div className="mt-2.5 flex flex-col items-stretch gap-1">
        <a href={`/clients/contracts/${c.slug}`} className={`cmap-btn ${size === "sm" ? "is-sm" : ""}`}>
          <Icon name="layers" size={size === "sm" ? 12 : 13} className="shrink-0" />
          <span className="truncate">Contract map</span>
        </a>
        <a href={contractUrl(c)} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1 py-0.5 text-[11px] text-ink-3 transition-colors hover:text-brand"><Icon name="external" size={11} />Open in Zoho</a>
      </div>
    </div>
  );
}

const OB_STATUS: Record<string, { label: string; cls: string; icon: IconName }> = {
  COMPLETED: { label: "Completed", cls: "bg-good/15 text-goodText", icon: "check" },
  "IN PROGRESS": { label: "In progress", cls: "bg-brand-soft text-brand-dark", icon: "clock" },
  "NOT STARTED": { label: "Not started", cls: "bg-plane text-ink-2 border border-line", icon: "dot" },
  Scheduled: { label: "Scheduled", cls: "border border-dashed border-line text-ink-3", icon: "calendar" },
};

function ObligationRow({ o, today }: { o: Obligation; today: Date }) {
  const st = OB_STATUS[o.status] ?? { label: titleCase(o.status), cls: "bg-plane text-ink-2", icon: "dot" as IconName };
  const due = parseZohoDate(o.due);
  const late = due && o.status !== "COMPLETED" && due < today;
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-snug">{o.title}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-3">
            <span>{o.category}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1"><Icon name={o.recurrence === "Recurring" ? "refresh" : "diamond"} size={10} />{o.recurrence}{o.dueNo ? ` (${o.dueNo.replace("DUE ", "due ")})` : ""}</span>
            <span aria-hidden>·</span>
            <span className={`num ${late ? "font-semibold text-crit" : ""}`}>{due ? `Due ${o.due}` : "Not scheduled yet"}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1"><Icon name="user" size={10} />{o.owner}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}><Icon name={st.icon} size={11} />{st.label}</span>
          {o.overdueTask && <span className="inline-flex items-center gap-1 rounded-full bg-crit/10 px-2 py-0.5 text-[10px] font-semibold text-crit"><Icon name="alert" size={10} />Overdue task</span>}
        </div>
      </div>
      {o.desc && <p className="mt-1 text-xs leading-relaxed text-ink-2">{o.desc}</p>}
    </li>
  );
}

/** One contract: its small page on the left, what Growthmak owes the client under it on the right. */
export function ContractBlock({ c, open = false }: { c: Contract & { matchedBy?: string | null }; open?: boolean }) {
  const s = obligationSummary(c);
  const today = new Date();
  const pct = (n: number) => (s.total ? (n / s.total) * 100 : 0);
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-field/50 p-3 sm:flex-row">
      <ContractPage c={c} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold leading-snug">{c.title}</div>
            <div className="mt-0.5 text-xs text-ink-3">
              {c.counterparty} · {c.type}{c.amount ? ` · ${c.amount}` : ""}{c.owner ? ` · owner ${c.owner}` : ""}
            </div>
            {c.matchedBy === "client-agreement" && (
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-3" title="Set this Service Order's Master Contract in Zoho Contracts to link it exactly">
                <Icon name="layers" size={11} />Under the client&apos;s Service Agreement · no Master Contract set in Zoho yet
              </div>
            )}
            {c.matchedBy === "name" && (
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-warnText" title="Fill the Contract ID in the project's Contract & CRM Link section in Zoho Projects to link it exactly">
                <Icon name="alert" size={11} />Linked by name · the project has no Contract ID yet
              </div>
            )}
          </div>
          <a href={contractUrl(c, "obligations")} target="_blank" rel="noreferrer" className="btn shrink-0 text-xs">
            Obligations in Zoho<Icon name="external" size={12} />
          </a>
        </div>

        {/* obligation progress */}
        <div className="mt-3">
          <div className="flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={`${s.done} of ${s.total} obligations completed, ${s.active} in progress`}>
            <div className="h-full shrink-0 bg-ink/70" style={{ width: `${pct(s.done)}%` }} />
            <div className="h-full shrink-0 bg-brand" style={{ width: `${pct(s.active)}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-ink/70" />{s.done} completed</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand" />{s.active} in progress</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-line" />{s.total - s.done - s.active} not started or scheduled</span>
            {s.attention > 0 && <span className="inline-flex items-center gap-1 font-semibold text-crit"><Icon name="alert" size={11} />{s.attention} with an overdue task</span>}
          </div>
        </div>

        <details className="group mt-2" open={open}>
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1 text-sm font-medium text-brand hover:underline">
            <Icon name="layers" size={14} />
            <span className="group-open:hidden">Show the {s.total} obligation{s.total === 1 ? "" : "s"}</span>
            <span className="hidden group-open:inline">Hide obligations</span>
          </summary>
          {s.total ? (
            <ul className="mt-1 divide-y divide-line">{c.obligations.map((o, i) => <ObligationRow key={i} o={o} today={today} />)}</ul>
          ) : (
            <p className="mt-1 text-sm text-ink-3">No obligations recorded on this contract yet.</p>
          )}
        </details>
      </div>
    </div>
  );
}

/** Placeholder when a client has no contract linked yet. */
export function NoContract() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3 text-sm text-ink-3">
      <span aria-hidden className="flex aspect-[1/1.414] w-10 items-center justify-center rounded-[4px] border border-dashed border-line"><Icon name="file" size={14} /></span>
      No contract linked to this client yet.
    </div>
  );
}

/** Square placeholder for a client's logo (logos come later). */
export function ClientMark({ name, size = 44 }: { name: string; size?: number }) {
  const logo = logoFor(name);
  if (logo)
    return (
      <img
        src={logo}
        alt=""
        aria-hidden
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="shrink-0 rounded-xl bg-white object-cover ring-1 ring-line"
        style={{ width: size, height: size }}
      />
    );
  const initials = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-plane font-semibold text-ink-2 ring-1 ring-line"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {initials || "?"}
    </span>
  );
}
