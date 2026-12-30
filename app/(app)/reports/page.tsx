// Monthly report: numbers only. "Set for a month" = deliverables due that month.
// Colour is used only as an identifier: orange = at risk, red = overdue.
// Managers see everyone; a member sees their own numbers and their own row.
import { requireUser } from "@/lib/auth";
import { ALL, monthData, groupByPerson, groupByClient, pct, type Row, type Pct } from "@/lib/metrics";
import { resolvePeriod } from "@/lib/period";
import { currentMonth } from "@/lib/time";
import { slipLabel } from "@/lib/status";
import { logoFor } from "@/lib/logos";
import { MonthPicker } from "@/components/Pickers";
import { CardTitle, Empty } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";

const RED = "#d03b3b";
const ORANGE = "#f07b16";

type Nums = { set: number; delivered: number; onTime: Pct; doneLate: number; pending: number; overdue: number; atRisk: number; pushed: number; slipped: number; delivery: Pct; slipPct: Pct };

/** The report's numbers for any group of rows. */
function nums(rows: Row[], live: boolean, excludeClientWait = false): Nums {
  const done = rows.filter((r) => r.done);
  const known = done.filter((r) => r.onTime !== null);
  const slipped = rows.filter((r) => r.slip && !(excludeClientWait && r.waitingClient)).length;
  return {
    set: rows.length,
    delivered: done.length,
    onTime: pct(known.filter((r) => r.onTime).length, known.length),
    doneLate: rows.filter((r) => r.slip === "LATE").length,
    pending: rows.filter((r) => !r.done).length,
    overdue: rows.filter((r) => r.slip === "OPEN").length,
    atRisk: live ? rows.filter((r) => r.state === "AT_RISK").length : 0,
    pushed: rows.filter((r) => r.slip === "MOVED").length,
    slipped,
    delivery: pct(done.length, rows.length),
    slipPct: pct(slipped, rows.length),
  };
}

const big = (p: Pct) => (p.value === null ? "—" : `${Math.round(p.value)}%`);

function topReason(rows: Row[]): string | null {
  const m = new Map<string, number>();
  for (const r of rows) if (r.slip && r.task.slipReason) m.set(r.task.slipReason, (m.get(r.task.slipReason) ?? 0) + 1);
  const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? `${slipLabel(best[0] as never)}${best[1] > 1 ? ` (${best[1]})` : ""}` : null;
}

/** A small coloured dot + count. Used only for overdue (red) and at risk (orange). */
function Flag({ n, color, label }: { n: number; color: string; label: string }) {
  if (!n) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-ink-2" title={`${n} ${label}`}>
      <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
      <span className="num">{n}</span> {label}
    </span>
  );
}

/** Thin neutral bar for a share (never a status colour). */
function Share({ p }: { p: Pct }) {
  const v = Math.max(0, Math.min(100, p.value ?? 0));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgb(var(--brand)/.12)]" aria-hidden>
      {p.value !== null && v > 0 && <div className="grow h-full rounded-full bg-[rgb(var(--brand))]" style={{ width: `${v}%` }} />}
    </div>
  );
}

function Tile({ icon, label, value, sub, p, children, tone = "brand" }: { icon: IconName; label: string; value: string; sub: string; p?: Pct; children?: React.ReactNode; tone?: "brand" | "teal" }) {
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2.5">
        <span className={`chip ${tone === "teal" ? "chip-teal" : ""}`} aria-hidden><Icon name={icon} size={15} /></span>
        <span className="text-sm font-medium text-ink-2">{label}</span>
      </div>
      <div>
        <div className="num text-[34px] font-semibold leading-none tracking-tight">{value}</div>
        <div className="mt-1.5 text-xs text-ink-3">{sub}{p?.small ? " · small sample" : ""}</div>
      </div>
      {p && <Share p={p} />}
      {children}
    </div>
  );
}

function SlipBreakdown({ n, live }: { n: Nums; live: boolean }) {
  const parts = [
    { key: "open", label: "Still open, overdue", value: n.overdue, color: RED, note: "past due and not done" },
    { key: "late", label: "Done late", value: n.doneLate, color: "rgb(var(--ink-2))", note: "finished after the due date" },
    { key: "moved", label: "Pushed to a later month", value: n.pushed, color: "rgb(var(--ink-3))", note: "due date moved out of the month" },
  ];
  const total = parts.reduce((a, b) => a + b.value, 0);
  return (
    <div className="card p-4">
      <CardTitle icon="trendDown" note={total ? `${total} of ${n.set} deliverables` : undefined}>Where the slips went</CardTitle>
      {total === 0 ? (
        <p className="text-sm text-ink-2">Nothing slipped this month.</p>
      ) : (
        <>
          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")}>
            {parts.filter((p) => p.value).map((p) => (
              <div key={p.key} className="grow h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
            ))}
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {parts.map((p) => (
              <li key={p.key} className="rounded-xl border border-line p-3">
                <div className="flex items-center gap-2 text-xs text-ink-2">
                  <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                  {p.label}
                </div>
                <div className="num mt-1.5 text-2xl font-semibold">{p.value}</div>
                <div className="text-[11px] text-ink-3">{p.note}</div>
              </li>
            ))}
          </ul>
        </>
      )}
      {live && n.atRisk > 0 && (
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: ORANGE }} />
          <span><b className="num">{n.atRisk}</b> more at risk of slipping (due within a working day, or confidence set low).</span>
        </p>
      )}
    </div>
  );
}

function Initials({ name }: { name: string }) {
  const s = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-plane text-[11px] font-semibold text-ink-2">{s}</span>;
}

function ClientMark({ name }: { name: string }) {
  const logo = logoFor(name);
  if (!logo) return <Initials name={name} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logo} alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-md border border-line bg-white object-contain p-0.5" />;
}

function PctCell({ p }: { p: Pct }) {
  return (
    <div className="min-w-[88px]">
      <div className={`num text-sm ${p.small ? "text-ink-3" : ""}`}>{big(p)} <span className="text-[11px] text-ink-3">{p.d ? `${p.n}/${p.d}` : ""}</span></div>
      <div className="mt-1"><Share p={p} /></div>
    </div>
  );
}

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const manager = user.role === "ADMIN";
  const sp = await searchParams;
  const { month: picked, options, label } = await resolvePeriod(sp);
  const month = picked === ALL ? currentMonth() : picked;
  const d = await monthData(month, manager ? {} : { userId: user.id });
  const live = d.live;

  const clientRows = d.rows.filter((r) => r.clientType === "CLIENT");
  const internalRows = d.rows.filter((r) => r.clientType === "INTERNAL");
  const c = nums(clientRows, live);
  const i = nums(internalRows, live);
  const all = nums(d.rows, live);

  const people = (await groupByPerson(d)).filter((p) => (manager ? p.rows.length > 0 : p.userId === user.id));
  const clients = manager ? (await groupByClient(d)).filter((x) => x.rows.length > 0) : [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{manager ? "Monthly report" : "Your monthly report"} · {label}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
            <span>Counts every deliverable due in {label}</span>
            <span>{live ? <span className="inline-flex items-center gap-1.5"><span className="live-dot" aria-hidden />Live, updates with each Zoho sync</span> : "Month closed"}</span>
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1"><span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: RED }} />Overdue</span>
              <span className="inline-flex items-center gap-1"><span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: ORANGE }} />At risk</span>
            </span>
          </div>
        </div>
        <MonthPicker months={options.filter((o) => o.value !== ALL)} value={month} />
      </div>

      {all.set === 0 ? (
        <div className="mt-6"><Empty>No deliverables were due in {label}{manager ? "" : " for you"}. Pick another month.</Empty></div>
      ) : (
        <>
          <h2 className="mt-6 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Client work</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile icon="check" label="Delivered" value={big(c.delivery)} sub={`${c.delivered} of ${c.set} due this month`} p={c.delivery} />
            <Tile icon="clock" label="On time" value={big(c.onTime)} sub={`${c.onTime.n} of ${c.onTime.d} delivered on or before the due date`} p={c.onTime} />
            <Tile icon="trendDown" label="Slipped" value={big(c.slipPct)} sub={`${c.slipped} of ${c.set} missed their due date`} p={c.slipPct}>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Flag n={c.overdue} color={RED} label="overdue" />
                <Flag n={c.atRisk} color={ORANGE} label="at risk" />
              </div>
            </Tile>
            <Tile icon="building" tone="teal" label="Internal (Growthmak, GrowthOS)" value={big(i.delivery)} sub={i.set ? `${i.delivered} of ${i.set} delivered · ${big(i.onTime)} on time · ${i.slipped} slipped` : "Nothing internal due"} p={i.delivery}>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Flag n={i.overdue} color={RED} label="overdue" />
                <Flag n={i.atRisk} color={ORANGE} label="at risk" />
              </div>
            </Tile>
          </div>

          <div className="mt-4">
            <SlipBreakdown n={all} live={live} />
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="p-4 pb-0">
              <CardTitle icon="users" note={manager ? `${people.length} people with work due` : "Only your row is shown"}>{manager ? "By person" : "Your row"}</CardTitle>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl w-full">
                <thead>
                  <tr>
                    <th className="text-left">Person</th>
                    <th className="!text-right">Set</th>
                    <th className="text-left">Delivered</th>
                    <th className="text-left">On time</th>
                    <th className="!text-right">Done late</th>
                    <th className="text-left">Pending</th>
                    <th className="text-left">Slipped</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => {
                    const n = nums(p.rows, live, true);
                    return (
                      <tr key={p.userId}>
                        <td><span className="flex items-center gap-2.5"><Initials name={p.name} /><span className="font-medium">{p.name}</span></span></td>
                        <td className="num text-right">{n.set}</td>
                        <td><PctCell p={n.delivery} /></td>
                        <td><PctCell p={n.onTime} /></td>
                        <td className="num text-right">{n.doneLate || <span className="text-ink-3">0</span>}</td>
                        <td>
                          <div className="num text-sm">{n.pending}</div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2"><Flag n={n.overdue} color={RED} label="overdue" /><Flag n={n.atRisk} color={ORANGE} label="at risk" /></div>
                        </td>
                        <td><PctCell p={n.slipPct} /></td>
                      </tr>
                    );
                  })}
                  {!people.length && <tr><td colSpan={7} className="text-center text-sm text-ink-3">Nothing due for you this month.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="px-4 pb-3 pt-2 text-[11px] text-ink-3">Set = due this month. Pending = not done yet. Slipped = overdue, done late or pushed out; waiting on the client doesn&apos;t count against a person.</p>
          </div>

          {manager && (
            <div className="card mt-4 overflow-hidden">
              <div className="p-4 pb-0">
                <CardTitle icon="briefcase" note={`${clients.length} clients`}>By client</CardTitle>
              </div>
              <div className="overflow-x-auto">
                <table className="tbl w-full">
                  <thead>
                    <tr>
                      <th className="text-left">Client</th>
                      <th className="!text-right">Set</th>
                      <th className="text-left">Delivered</th>
                      <th className="text-left">Slipped</th>
                      <th className="text-left">Top slip reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((x) => {
                      const n = nums(x.rows, live);
                      const reason = topReason(x.rows);
                      return (
                        <tr key={x.name}>
                          <td>
                            <span className="flex items-center gap-2.5">
                              <ClientMark name={x.name} />
                              <span className="font-medium">{x.name}</span>
                              {x.type === "INTERNAL" && <span className="rounded-full bg-plane px-2 py-0.5 text-[10px] font-medium text-ink-2">Internal</span>}
                            </span>
                          </td>
                          <td className="num text-right">{n.set}</td>
                          <td><PctCell p={n.delivery} /></td>
                          <td>
                            <PctCell p={n.slipPct} />
                            <div className="mt-0.5 flex flex-wrap gap-x-2"><Flag n={n.overdue} color={RED} label="overdue" /><Flag n={n.atRisk} color={ORANGE} label="at risk" /></div>
                          </td>
                          <td className="text-sm">{reason ?? <span className="text-ink-3">{n.slipped ? "No reason given" : "—"}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
