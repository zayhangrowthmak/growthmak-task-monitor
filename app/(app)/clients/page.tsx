import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Meter, ratioTone, onTimeTone } from "@/components/Viz";
import { peopleLabel } from "@/lib/people";
import { requireAdmin } from "@/lib/auth";
import { ALL, monthData, groupByClient, type FullTask } from "@/lib/metrics";
import { resolvePeriod } from "@/lib/period";
import { addMonths, currentMonth, fmtDate, monthLabel } from "@/lib/time";
import { MonthPicker } from "@/components/Pickers";
import { ClientTypeBadge, PctText, StatePill, Empty } from "@/components/ui";
import { statusWord } from "@/lib/report";
import { slipLabel } from "@/lib/status";
import { prisma } from "@/lib/db";
import { clientOf } from "@/lib/clients";
import { contractsFor, obligationSummary, unmatchedContracts, CONTRACTS_SNAPSHOT_DATE } from "@/lib/contracts";
import { ContractBlock, ContractPage, NoContract, ClientMark } from "@/components/Contracts";

const anchor = (name: string) => `client-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** Contracts linked to a client, with a heading. */
function ClientContracts({ name }: { name: string }) {
  const list = contractsFor(name);
  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="chip chip-teal" aria-hidden><Icon name="file" size={15} /></span>
        <h3 className="text-sm font-semibold">Contract{list.length === 1 ? "" : "s"}</h3>
        {list.length > 0 && <span className="text-xs text-ink-3">from Zoho Contracts · preview as of {CONTRACTS_SNAPSHOT_DATE}</span>}
      </div>
      {list.length ? <div className="grid gap-3 2xl:grid-cols-2">{list.map((c) => <ContractBlock key={c.slug} c={c} />)}</div> : <NoContract />}
    </div>
  );
}

async function clientTrend(name: string, month: string, tasks: FullTask[]) {
  const out: { label: string; value: number | null; d: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const mo = addMonths(month, -i);
    const c = (await groupByClient(await monthData(mo, { tasks }))).find((x) => x.name === name);
    out.push({ label: monthLabel(mo, true).split(" ")[0], value: c?.metrics.delivery.value ?? null, d: c?.metrics.planned ?? 0 });
  }
  return out;
}

export default async function Clients({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const { month: picked, options, label } = await resolvePeriod(sp);
  const month = picked === ALL ? currentMonth() : picked;
  const d = await monthData(month);
  const clients = await groupByClient(d);
  const trends = new Map<string, Awaited<ReturnType<typeof clientTrend>>>();
  for (const c of clients) trends.set(c.name, await clientTrend(c.name, month, d.tasks));
  const view = sp.view === "icons" ? "icons" : "cards";

  // Every client we work with (active Zoho projects), not only those with deliverables this month
  const projects = await prisma.project.findMany({ where: { active: true } });
  const everyone = new Map<string, { name: string; type: "CLIENT" | "INTERNAL" }>();
  for (const p of projects) {
    const c = clientOf({ clientFromTag: null }, p);
    if (!everyone.has(c.name)) everyone.set(c.name, c);
  }
  for (const c of clients) everyone.set(c.name, { name: c.name, type: c.type });
  const byName = new Map(clients.map((c) => [c.name, c]));
  const all = [...everyone.values()].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "CLIENT" ? -1 : 1));
  const others = all.filter((c) => !byName.has(c.name));
  const loose = unmatchedContracts(all.filter((c) => c.type === "CLIENT").map((c) => c.name));
  const q = (v: string) => `/clients?month=${month}${v === "icons" ? "&view=icons" : ""}`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">By client · {label}</h1>
          <p className="text-sm text-ink-2 mt-1">Planned vs completed for the month, what&apos;s waiting on each client, and the deliverable list. Export a client-friendly PDF (no internal ratings) for client calls.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-line bg-field p-0.5 text-sm" role="tablist" aria-label="Clients view">
            <Link href={q("icons")} role="tab" aria-selected={view === "icons"} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 ${view === "icons" ? "bg-brand-soft font-medium text-brand-dark" : "text-ink-2 hover:bg-plane hover:text-ink"}`}><Icon name="grid" size={14} />Icons</Link>
            <Link href={q("cards")} role="tab" aria-selected={view === "cards"} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 ${view === "cards" ? "bg-brand-soft font-medium text-brand-dark" : "text-ink-2 hover:bg-plane hover:text-ink"}`}><Icon name="layers" size={14} />Cards</Link>
          </div>
          <MonthPicker months={options.filter((o) => o.value !== ALL)} value={month} />
        </div>
      </div>

      {view === "icons" ? (
        <div className="mt-6">
          <p className="mb-3 text-sm text-ink-2">{all.filter((c) => c.type === "CLIENT").length} clients · tap one to open its card, deliverables and contract.</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-2.5">
            {all.map((c) => {
              const row = byName.get(c.name);
              const contracts = contractsFor(c.name);
              const obl = contracts.reduce((n, k) => n + obligationSummary(k).total, 0);
              const late = contracts.reduce((n, k) => n + obligationSummary(k).attention, 0);
              return (
                <li key={c.name}>
                  <Link href={`${q("cards")}#${anchor(c.name)}`} className="lift flex h-full flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-2 py-2.5 text-center hover:border-brand/50">
                    <ClientMark name={c.name} size={38} />
                    <span className="line-clamp-2 text-[13px] font-medium leading-tight">{c.name}</span>
                    <span className="mt-auto flex flex-wrap items-center justify-center gap-1 text-[11px] text-ink-3">
                      {c.type === "INTERNAL" ? <ClientTypeBadge type="INTERNAL" /> : null}
                      {row ? <span className="num" title="Delivered this month · deliverables due">{row.metrics.delivery.value === null ? "—" : `${Math.round(row.metrics.delivery.value)}%`} · {row.metrics.planned} due</span> : <span>Nothing due</span>}
                    </span>
                    {contracts.length > 0 && (
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${late ? "bg-crit/10 text-crit" : "bg-brand-soft text-brand-dark"}`} title={`${contracts.length} contract(s), ${obl} obligations${late ? `, ${late} with an overdue task` : ""}`} aria-label={`${contracts.length} contract(s)${late ? `, ${late} obligations with an overdue task` : ""}`}>
                        <Icon name="file" size={10} />{contracts.length}{late ? <><Icon name="alert" size={10} className="ml-1" />{late}</> : null}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {loose.length > 0 && (
            <div className="mt-8">
              <h2 className="text-sm font-semibold">Contracts not linked to a client yet <span className="font-normal text-ink-3">· {loose.length}, until contracts are mapped to Zoho projects</span></h2>
              <div className="mt-3 flex flex-wrap gap-4">{loose.map((c) => <ContractPage key={c.slug} c={c} size="sm" />)}</div>
            </div>
          )}
        </div>
      ) : (
      <>
      {!clients.length && <div className="mt-6"><Empty>No planned deliverables in {label}.</Empty></div>}
      {clients.map((c) => (
        <section key={c.name} id={anchor(c.name)} className="mt-6 card scroll-mt-24 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3"><ClientMark name={c.name} size={36} /><h2 className="text-lg font-semibold">{c.name}</h2><ClientTypeBadge type={c.type} /></div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/reports/${month}/client?name=${encodeURIComponent(c.name)}&view=1`} target="_blank" rel="noopener" className="btn"><Icon name="eye" size={15} />View client PDF</a>
              <a href={`/api/reports/${month}/client?name=${encodeURIComponent(c.name)}`} className="btn"><Icon name="download" size={15} />Download</a>
            </div>
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-4 text-sm">
            <div><div className="label">Delivered</div><div className="mt-1 text-xl font-semibold"><PctText p={c.metrics.delivery} /></div><div className="mt-2"><Meter value={c.metrics.delivery.value} tone={c.metrics.delivery.small ? "none" : ratioTone(c.metrics.delivery.value)} label={`Delivered ${c.metrics.delivery.value ?? 0}%`} /></div></div>
            <div><div className="label">On time</div><div className="mt-1 text-xl font-semibold"><PctText p={c.metrics.onTime} /></div><div className="mt-2"><Meter value={c.metrics.onTime.value} tone={c.metrics.onTime.small ? "none" : onTimeTone(c.metrics.onTime.value)} delay={120} label={`On time ${c.metrics.onTime.value ?? 0}%`} /></div></div>
            <div><div className="label">Slipped</div><div className="mt-1 text-xl font-semibold num">{c.metrics.slipped}</div></div>
            <div>
              <div className="label">Last 6 months</div>
              <div className="mt-2" role="img" aria-label={`Delivery rate by month: ${trends.get(c.name)!.map((t) => `${t.label} ${t.value === null ? "no plan" : `${t.value}%`}`).join(", ")}`}>
                <div className="flex h-9 items-end gap-1.5 border-b border-line">
                  {trends.get(c.name)!.map((t, i) => (
                    <div key={i} className="flex h-full w-6 items-end" title={`${t.label}: ${t.value === null ? "no plan" : `${t.value}% of ${t.d}`}`}>
                      <div
                        className="rise w-full rounded-t-[3px] bg-brand"
                        style={{ height: !t.value ? "2px" : `${Math.max(6, t.value)}%`, opacity: t.value === null ? 0.25 : 1, ["--d" as string]: `${i * 70}ms` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex gap-1.5" aria-hidden>
                  {trends.get(c.name)!.map((t, i) => <span key={i} className="w-6 text-center text-[10px] text-ink-3">{t.label}</span>)}
                </div>
              </div>
            </div>
          </div>
          {c.waiting.length > 0 && (
            <div className="mt-3 rounded-lg bg-warn/10 p-3 text-sm">
              <div className="font-semibold">Waiting on client ({c.waiting.length})</div>
              <ul className="mt-1 space-y-0.5">{c.waiting.sort((a, b) => b.days - a.days).map((w) => <li key={w.row.task.id}>• {w.row.task.name} — <b>{w.days} days</b>{w.row.task.slipNote ? `: ${w.row.task.slipNote}` : ""}</li>)}</ul>
            </div>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="tbl w-full">
              <thead><tr><th>Deliverable</th><th>Owner</th><th>Status</th><th>Conf.</th><th>Zoho ID</th><th>Planned due</th><th>Done on</th><th>Reason / remarks</th></tr></thead>
              <tbody>
                {[...c.rows].sort((a, b) => Number(a.done) - Number(b.done)).map((r) => (
                  <tr key={r.task.id}>
                    <td className="max-w-[260px]"><Link href={`/tasks/${r.task.id}`} className="hover:text-brand">{r.task.name}</Link></td>
                    <td className="whitespace-nowrap">{peopleLabel(r.task)}</td>
                    <td className="whitespace-nowrap"><StatePill state={r.state} title={statusWord(r)} /></td>
                    <td className="num">{r.task.userConfidence ?? "—"}</td>
                    <td className="font-mono text-xs">{r.task.key}</td>
                    <td className="num whitespace-nowrap">{fmtDate(r.plannedDue)}</td>
                    <td className="num whitespace-nowrap">{r.doneAt ? fmtDate(r.doneAt) : r.done ? "done" : "—"}</td>
                    <td className="text-xs text-ink-2 max-w-[240px]">{r.task.slipReason ? `${slipLabel(r.task.slipReason)}${r.task.slipNote ? `: ${r.task.slipNote}` : ""}` : r.task.comments[0]?.text ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {c.type === "CLIENT" && <ClientContracts name={c.name} />}
        </section>
      ))}
      {others.length > 0 && (
        <>
          <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-ink-3">Other clients · nothing due in {label}</h2>
          {others.map((c) => (
            <section key={c.name} id={anchor(c.name)} className="mt-4 card scroll-mt-24 p-4">
              <div className="flex items-center gap-3"><ClientMark name={c.name} size={36} /><h2 className="text-lg font-semibold">{c.name}</h2><ClientTypeBadge type={c.type} /></div>
              {c.type === "CLIENT" ? <ClientContracts name={c.name} /> : <p className="mt-2 text-sm text-ink-3">Internal work.</p>}
            </section>
          ))}
        </>
      )}
      {loose.length > 0 && (
        <section id="unlinked-contracts" className="mt-10 card scroll-mt-24 p-4">
          <div className="flex items-center gap-3">
            <span className="chip chip-teal" aria-hidden><Icon name="file" size={15} /></span>
            <div>
              <h2 className="text-lg font-semibold">Contracts not linked to a client yet</h2>
              <p className="text-xs text-ink-3">These clients have no Zoho project the dashboard can match yet. They move into their client&apos;s card once contracts are mapped to projects.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 2xl:grid-cols-2">{loose.map((c) => <ContractBlock key={c.slug} c={c} />)}</div>
        </section>
      )}
      </>
      )}
    </div>
  );
}
