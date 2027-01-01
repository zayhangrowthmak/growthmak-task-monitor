import { ensureLogos, logoFor, logoSource } from "@/lib/logos";
import { ClientMenu } from "@/components/ClientMenu";
import { notRemoved } from "@/lib/zoho/sync";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Meter } from "@/components/Viz";
import { peopleLabel } from "@/lib/people";
import { requireUser } from "@/lib/auth";
import { ALL, monthData, groupByClient, type FullTask } from "@/lib/metrics";
import { resolvePeriod } from "@/lib/period";
import { addMonths, currentMonth, fmtDate, monthLabel } from "@/lib/time";
import { MonthPicker } from "@/components/Pickers";
import { ClientTypeBadge, PctText, StatePill, Empty, deliveryColor } from "@/components/ui";
import { statusWord } from "@/lib/report";
import { slipLabel } from "@/lib/status";
import { prisma } from "@/lib/db";
import { clientOf } from "@/lib/clients";
import { obligationSummary } from "@/lib/contracts";
import { contractBook, contractsOfClient, unlinkedContracts, type ContractBook } from "@/lib/contractStore";
import { ContractBlock, ContractPage, NoContract, ClientMark } from "@/components/Contracts";

const anchor = (name: string) => `client-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** Contracts linked to a client, with a heading. */
function ClientContracts({ name, book }: { name: string; book: ContractBook }) {
  const list = contractsOfClient(book, name);
  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center gap-2">
        
        <h3 className="text-sm font-medium">Contract{list.length === 1 ? "" : "s"}</h3>
        {list.length > 0 && <span className="text-xs text-ink-3">from Zoho Contracts · {book.source === "zoho" ? `read ${book.asOf}` : `saved copy of ${book.asOf}`}</span>}
      </div>
      {list.length ? <div className="grid gap-3 2xl:grid-cols-2">{list.map((c) => <ContractBlock key={c.slug} c={c} />)}</div> : <NoContract />}
    </div>
  );
}

/** Six months of delivery per client, computed once for all clients (not once per client). */
async function clientTrends(month: string, tasks: FullTask[]) {
  const out = new Map<string, { label: string; value: number | null; d: number }[]>();
  for (let i = 5; i >= 0; i--) {
    const mo = addMonths(month, -i);
    const label = monthLabel(mo, true).split(" ")[0];
    const byName = new Map((await groupByClient(await monthData(mo, { tasks, light: true }))).map((c) => [c.name, c]));
    for (const name of new Set([...out.keys(), ...byName.keys()])) {
      const c = byName.get(name);
      const arr = out.get(name) ?? Array.from({ length: 5 - i }, (_, k) => ({ label: monthLabel(addMonths(month, -5 + k), true).split(" ")[0], value: null, d: 0 }));
      arr.push({ label, value: c?.metrics.delivery.value ?? null, d: c?.metrics.planned ?? 0 });
      out.set(name, arr);
    }
  }
  return out;
}

type Dir = {
  name: string;
  type: "CLIENT" | "INTERNAL";
  active: boolean;
  projects: { id: string; name: string; active: boolean; url: string | null; status: string | null }[];
  total: number;
  open: number;
  done: number;
  overdue: number;
  last: Date | null;
};

/** Every client we have ever had a Zoho project for, with all-time task counts. */
async function clientDirectory(): Promise<Dir[]> {
  const [projects, tasks] = await Promise.all([
    prisma.project.findMany({ where: notRemoved, orderBy: { name: "asc" } }),
    prisma.task.findMany({ where: { deleted: false }, select: { projectId: true, clientFromTag: true, isClosed: true, bucket: true, dueDate: true, updatedAtZoho: true } }),
  ]);
  const byId = new Map(projects.map((p) => [p.id, p]));
  const dir = new Map<string, Dir>();
  const entry = (name: string, type: "CLIENT" | "INTERNAL") => {
    let e = dir.get(name);
    if (!e) dir.set(name, (e = { name, type, active: false, projects: [], total: 0, open: 0, done: 0, overdue: 0, last: null }));
    return e;
  };
  for (const p of projects) {
    const c = clientOf({ clientFromTag: null }, p);
    const e = entry(c.name, c.type);
    e.projects.push({ id: p.id, name: p.name, active: p.active, url: p.url, status: p.zohoStatus });
    if (p.active) e.active = true;
  }
  const now = new Date();
  for (const t of tasks) {
    const p = byId.get(t.projectId);
    if (!p) continue;
    const c = clientOf(t, p);
    const e = entry(c.name, c.type);
    if (p.active) e.active = true;
    if (t.bucket === "CLOSED") continue; // closed as not needed
    const done = t.isClosed || t.bucket === "COMPLETED";
    e.total++;
    if (done) e.done++;
    else {
      e.open++;
      if (t.dueDate && t.dueDate < now) e.overdue++;
    }
    if (t.updatedAtZoho && (!e.last || t.updatedAtZoho > e.last)) e.last = t.updatedAtZoho;
  }
  return [...dir.values()].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "CLIENT" ? -1 : 1));
}

const SHOWS = [
  { key: "active", label: "Actively working", icon: "zap" },
  { key: "inactive", label: "Not active", icon: "archive" },
  { key: "all", label: "All", icon: "users" },
] as const;

function ActivePill({ active }: { active: boolean }) {
  return active ? (
    <span className="text-xs text-ink-2">Active</span>
  ) : (
    <span className="text-xs text-ink-3">Not active</span>
  );
}

export default async function Clients({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await ensureLogos();
  const viewer = await requireUser();
  const manager = viewer.role === "ADMIN";
  const sp = await searchParams;
  const { month: picked, options, label } = await resolvePeriod(sp);
  const allTime = picked === ALL;
  const month = allTime ? currentMonth() : picked;
  const view = sp.view === "cards" ? "cards" : "icons";
  const show = (SHOWS.find((x) => x.key === sp.show)?.key ?? "active") as (typeof SHOWS)[number]["key"];

  const directory = await clientDirectory();
  const zohoUrlOf = (name: string) => { const e = directory.find((x) => x.name === name); return (e?.projects.find((p) => p.active && p.url) ?? e?.projects.find((p) => p.url))?.url ?? null; };
  const counts = {
    active: directory.filter((c) => c.active).length,
    inactive: directory.filter((c) => !c.active).length,
    all: directory.length,
  };
  const listed = directory.filter((c) => (show === "all" ? true : show === "active" ? c.active : !c.active));
  const listedNames = new Set(listed.map((c) => c.name));

  // This month's numbers (not needed for the all-time view)
  const d = allTime ? null : await monthData(month);
  const clients = d ? (await groupByClient(d)).filter((c) => listedNames.has(c.name) || !directory.some((x) => x.name === c.name)) : [];
  const trends = d && view === "cards" ? await clientTrends(month, d.tasks) : new Map<string, { label: string; value: number | null; d: number }[]>();
  const byName = new Map(clients.map((c) => [c.name, c]));
  const others = listed.filter((c) => !byName.has(c.name));
  const book = await contractBook();
  const loose = unlinkedContracts(book);

  const link = (o: { view?: string; show?: string }) => {
    const p = new URLSearchParams();
    p.set("month", picked);
    if ((o.view ?? view) === "cards") p.set("view", "cards");
    const sh = o.show ?? show;
    if (sh !== "active") p.set("show", sh);
    return `/clients?${p.toString()}`;
  };
  const tab = (on: boolean) => `inline-flex items-center gap-1.5 rounded-md px-3 py-1 max-sm:py-2 ${on ? "bg-field font-medium text-ink shadow-[inset_0_0_0_1px_rgb(var(--line))]" : "text-ink-2 hover:bg-plane hover:text-ink"}`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-medium leading-[1.1] tracking-[-0.025em]">Clients · {label}</h1>
          <p className="text-sm text-ink-2 mt-1">
            Every client we have a Zoho project for. Active means at least one of their projects is live in Zoho Projects. Pick a month to see that month&apos;s deliverables, or All time for the full list.
          </p>
        </div>
        <MonthPicker months={options} value={picked} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-line bg-field p-0.5 text-sm" role="tablist" aria-label="Which clients">
          {SHOWS.map((x) => (
            <Link key={x.key} href={link({ show: x.key })} role="tab" aria-selected={show === x.key} className={tab(show === x.key)}>
              <Icon name={x.icon} size={14} />{x.label} <span className="num text-ink-3">{counts[x.key]}</span>
            </Link>
          ))}
        </div>
        <div className="flex rounded-lg border border-line bg-field p-0.5 text-sm" role="tablist" aria-label="Layout">
          <Link href={link({ view: "icons" })} role="tab" aria-selected={view === "icons"} className={tab(view === "icons")}><Icon name="grid" size={14} />Icons</Link>
          <Link href={link({ view: "cards" })} role="tab" aria-selected={view === "cards"} className={tab(view === "cards")}><Icon name="layers" size={14} />Cards</Link>
        </div>
      </div>

      {!listed.length && <div className="mt-6"><Empty>No clients here.</Empty></div>}

      {view === "icons" ? (
        <div className="mt-5">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-2.5">
            {listed.map((c) => {
              const row = byName.get(c.name);
              const contracts = c.type === "CLIENT" ? contractsOfClient(book, c.name) : [];
              const obl = contracts.reduce((n, k) => n + obligationSummary(k).total, 0);
              const late = contracts.reduce((n, k) => n + obligationSummary(k).attention, 0);
              return (
                <li key={c.name} className="group/tile relative">
                  {viewer.role === "ADMIN" && <ClientMenu client={c.name} uploaded={logoSource(c.name) === "uploaded"} hasLogo={!!logoFor(c.name)} zohoUrl={zohoUrlOf(c.name)} className="!absolute right-1 top-1 z-10 opacity-0 transition-opacity focus-within:opacity-100 group-hover/tile:opacity-100 max-md:opacity-100" />}
                  <Link
                    href={`${link({ view: "cards" })}#${anchor(c.name)}`}
                    className={`lift flex h-full flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-2 py-2.5 text-center ${c.active ? "" : "opacity-60"}`}
                    title={`${c.name} · ${c.active ? "active" : "not active"} · ${c.total} tasks all time, ${c.open} open`}
                  >
                    <span className="relative">
                      <ClientMark name={c.name} size={38} />
                    </span>
                    <span className="line-clamp-2 text-[13px] font-medium leading-tight">{c.name}</span>
                    <span className="mt-auto flex flex-wrap items-center justify-center gap-1 text-[11px] text-ink-3">
                      {c.type === "INTERNAL" ? <ClientTypeBadge type="INTERNAL" /> : null}
                      {allTime ? (
                        <span className="num">{c.open} open · {c.done} done</span>
                      ) : row ? (
                        <span className="num" title="Delivered this month · deliverables due">{row.metrics.delivery.value === null ? "—" : `${Math.round(row.metrics.delivery.value)}%`} · {row.metrics.planned} due</span>
                      ) : (
                        <span>Nothing due</span>
                      )}
                    </span>
                    {contracts.length > 0 && (
                      <span className="mono inline-flex items-center gap-1.5 text-[11px] text-ink-3" title={`${contracts.length} contract(s), ${obl} obligations${late ? `, ${late} with an overdue task` : ""}`}>
                        <Icon name="file" size={12} />{contracts.length}{late ? <><span aria-hidden className="ml-1 h-1.5 w-1.5 rounded-full bg-crit" />{late}</> : null}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {loose.length > 0 && show !== "inactive" && (
            <div className="mt-8">
              <h2 className="text-sm font-medium">Contracts not linked to a client yet <span className="font-normal text-ink-3">· {loose.length}, no Zoho project carries their Contract ID yet</span></h2>
              <div className="mt-3 flex flex-wrap gap-4">{loose.map((c) => <ContractPage key={c.slug} c={c} size="sm" />)}</div>
            </div>
          )}
        </div>
      ) : allTime ? (
        <>
          {listed.map((c) => (
            <section key={c.name} id={anchor(c.name)} className="mt-5 card scroll-mt-24 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3"><ClientMark name={c.name} size={36} /><h2 className="text-lg font-medium">{c.name}</h2><ClientTypeBadge type={c.type} /><ActivePill active={c.active} /></div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {c.projects.map((p) => (
                    <a key={p.id} href={p.url ?? "#"} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] hover:text-brand ${p.active ? "text-ink-2" : "text-ink-3 line-through decoration-ink-3/50"}`} title={`${p.name} · ${p.status ?? (p.active ? "active" : "not active")} in Zoho`}>
                      <Icon name="briefcase" size={11} />{p.name}
                    </a>
                  ))}
                  {viewer.role === "ADMIN" && <ClientMenu client={c.name} uploaded={logoSource(c.name) === "uploaded"} hasLogo={!!logoFor(c.name)} zohoUrl={zohoUrlOf(c.name)} />}
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                <div><dt className="label">Tasks, all time</dt><dd className="mt-1 text-xl font-medium num">{c.total}</dd></div>
                <div><dt className="label">Done</dt><dd className="mt-1 text-xl font-medium num">{c.done}</dd></div>
                <div><dt className="label">Open</dt><dd className="mt-1 text-xl font-medium num">{c.open}</dd></div>
                <div><dt className="label">Open and overdue</dt><dd className="mt-1 text-xl font-medium num">{c.overdue}</dd></div>
                <div><dt className="label">Last activity</dt><dd className="mt-1 text-base font-medium num">{c.last ? fmtDate(c.last) : "—"}</dd></div>
              </dl>
              {c.total > 0 && (
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={`${c.done} of ${c.total} tasks done`}>
                  <div className="h-full shrink-0 bg-brand" style={{ width: `${(c.done / c.total) * 100}%` }} />
                  <div className="h-full shrink-0 bg-crit/70" style={{ width: `${(c.overdue / c.total) * 100}%` }} />
                </div>
              )}
              {c.type === "CLIENT" && <ClientContracts name={c.name} book={book} />}
            </section>
          ))}
        </>
      ) : (
      <>
      {!clients.length && <div className="mt-6"><Empty>No planned deliverables in {label}.</Empty></div>}
      {clients.map((c) => (
        <section key={c.name} id={anchor(c.name)} className="mt-6 card scroll-mt-24 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3"><ClientMark name={c.name} size={36} /><h2 className="text-lg font-medium">{c.name}</h2><ClientTypeBadge type={c.type} />{directory.find((x) => x.name === c.name) && <ActivePill active={directory.find((x) => x.name === c.name)!.active} />}</div>
            <div className="flex flex-wrap gap-2">
              {manager && <>
              <a href={`/api/reports/${month}/client?name=${encodeURIComponent(c.name)}&view=1`} target="_blank" rel="noopener" className="btn"><Icon name="eye" size={15} />View client PDF</a>
              <a href={`/api/reports/${month}/client?name=${encodeURIComponent(c.name)}`} className="btn"><Icon name="download" size={15} />Download</a>
              <ClientMenu client={c.name} uploaded={logoSource(c.name) === "uploaded"} hasLogo={!!logoFor(c.name)} zohoUrl={zohoUrlOf(c.name)} />
              </>}
            </div>
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-4 text-sm">
            <div><div className="label">Delivered</div><div className="mt-1 text-xl font-medium"><PctText p={c.metrics.delivery} /></div><div className="mt-2"><Meter value={c.metrics.delivery.value} color={deliveryColor(c.metrics.delivery.value, c.metrics.delivery.small)} label={`Delivered ${c.metrics.delivery.value ?? 0}%`} /></div></div>
            <div><div className="label">On time</div><div className="mt-1 text-xl font-medium"><PctText p={c.metrics.onTime} /></div><div className="mt-2"><Meter value={c.metrics.onTime.value} color={c.metrics.onTime.small ? "rgb(var(--ink-3))" : "rgb(var(--ink-2))"} delay={120} label={`On time ${c.metrics.onTime.value ?? 0}%`} /></div></div>
            <div><div className="label">Slipped</div><div className="mt-1 text-xl font-medium num">{c.metrics.slipped}</div></div>
            <div>
              <div className="label">Last 6 months</div>
              <div className="mt-2" role="img" aria-label={`Delivery rate by month: ${trends.get(c.name)!.map((t) => `${t.label} ${t.value === null ? "no plan" : `${t.value}%`}`).join(", ")}`}>
                <div className="flex h-9 items-end gap-1.5 border-b border-line">
                  {trends.get(c.name)!.map((t, i) => (
                    <div key={i} className="flex h-full w-6 items-end" title={`${t.label}: ${t.value === null ? "no plan" : `${t.value}% of ${t.d}`}`}>
                      <div
                        className={`rise w-full rounded-t-[3px] ${i === trends.get(c.name)!.length - 1 ? "bg-brand" : "bg-ink/20"}`}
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
            <div className="mt-4 rounded-lg border border-line p-3 text-sm">
              <div className="font-medium">Waiting on client ({c.waiting.length})</div>
              <ul className="mt-1 space-y-0.5">{c.waiting.sort((a, b) => b.days - a.days).map((w) => <li key={w.row.task.id}>• {w.row.task.name} — <b>{w.days} days</b>{w.row.task.slipNote ? `: ${w.row.task.slipNote}` : ""}</li>)}</ul>
            </div>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="tbl w-full">
              <thead><tr><th>Deliverable</th><th>Owner</th><th>Status</th><th>Conf.</th><th>Zoho ID</th><th>Due</th><th>Done on</th><th>Reason / remarks</th></tr></thead>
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
          {c.type === "CLIENT" && <ClientContracts name={c.name} book={book} />}
        </section>
      ))}
      {others.length > 0 && (
        <>
          <h2 className="mt-10 text-sm font-medium text-ink-2">Nothing due in {label}</h2>
          {others.map((c) => (
            <section key={c.name} id={anchor(c.name)} className="relative mt-4 card scroll-mt-24 p-4">
              {viewer.role === "ADMIN" && <ClientMenu client={c.name} uploaded={logoSource(c.name) === "uploaded"} hasLogo={!!logoFor(c.name)} zohoUrl={zohoUrlOf(c.name)} className="!absolute right-3 top-3" />}
              <div className="flex flex-wrap items-center gap-3 pr-10"><ClientMark name={c.name} size={36} /><h2 className="text-lg font-medium">{c.name}</h2><ClientTypeBadge type={c.type} /><ActivePill active={c.active} /><span className="text-xs text-ink-3 num">{c.open} open · {c.done} done all time</span></div>
              {c.type === "CLIENT" ? <ClientContracts name={c.name} book={book} /> : <p className="mt-2 text-sm text-ink-3">Internal work.</p>}
            </section>
          ))}
        </>
      )}
      </>
      )}

      {view === "cards" && loose.length > 0 && show !== "inactive" && (
        <section id="unlinked-contracts" className="mt-10 card scroll-mt-24 p-4">
          <div className="flex items-center gap-3">
            
            <div>
              <h2 className="text-lg font-medium">Contracts not linked to a client yet</h2>
              <p className="text-xs text-ink-3">No project in Zoho Projects carries these Contract IDs yet. Once a project has the Contract ID in its Contract &amp; CRM Link section (Create Project on the deal does this), the contract moves into that client&apos;s card on the next sync.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 2xl:grid-cols-2">{loose.map((c) => <ContractBlock key={c.slug} c={c} />)}</div>
        </section>
      )}
    </div>
  );
}
