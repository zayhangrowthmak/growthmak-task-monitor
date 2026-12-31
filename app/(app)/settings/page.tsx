/* eslint-disable @next/next/no-img-element */
import { notRemoved } from "@/lib/zoho/sync";
import { requireAdmin } from "@/lib/auth";
import { Icon } from "@/components/Icon";
import { auditText } from "@/lib/auditText";
import { prisma, getState } from "@/lib/db";
import { config, zohoConfigured } from "@/lib/config";
import { zohoConnected } from "@/lib/zoho/client";
import { cliqConfigured } from "@/lib/cliq";
import { cleanProjectName, clientOf } from "@/lib/clients";
import { ensureLogos, logoFor, logoSource } from "@/lib/logos";
import { LogoUploader } from "@/components/LogoUploader";
import { fmtDateTime } from "@/lib/time";
import { syncNow, testCliq, setProjectClient, setUserActive, saveSettingsAction, setCliqEmail, addRecurring, toggleRecurring } from "@/app/actions";
import { getSettings } from "@/lib/settings";
import { ClientTypeBadge } from "@/components/ui";
import { mailConnected } from "@/lib/mail";
import { feedbackLabel } from "@/lib/feedback";

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const [connected, logs, projects, users, lastOk, alerts] = await Promise.all([
    zohoConnected(),
    prisma.syncLog.findMany({ orderBy: { startedAt: "desc" }, take: 12 }),
    prisma.project.findMany({ where: notRemoved, orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { tasks: true } } } }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    getState("sync.last_ok"),
    prisma.alertLog.findMany({ orderBy: { sentAt: "desc" }, take: 8, include: { task: true } }),
  ]);
  const [mailOk, feedback, mailAcct] = await Promise.all([
    mailConnected(),
    prisma.feedback.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    getState("zohomail.account"),
  ]);
  const mailFrom = mailAcct ? (JSON.parse(mailAcct).fromAddress as string) : null;
  const st = await getSettings();
  const [templates, auditRows, zohoScopes] = await Promise.all([
    prisma.recurringTemplate.findMany({ orderBy: [{ active: "desc" }, { title: "asc" }] }),
    prisma.auditLog.findMany({ orderBy: { at: "desc" }, take: 40 }),
    getState("zoho.scopes"),
  ]);
  const canWrite = !!zohoScopes && /tasks\.UPDATE/i.test(zohoScopes);
  const [contractsOk, contractsErr, contractCount, mappedProjects] = await Promise.all([
    getState("contracts.last_ok"),
    getState("contracts.last_error"),
    prisma.contract.count({ where: { removedAt: null } }),
    prisma.project.count({ where: { contractId: { not: null } } }),
  ]);
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const webhookUrl = `${config.appUrl}/api/webhooks/zoho?secret=${config.zoho.webhookSecret ? "••••••" : "<set ZOHO_WEBHOOK_SECRET>"}`;
  const Ok = ({ ok }: { ok: boolean }) => (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${ok ? "bg-good/10 text-goodText" : "bg-crit/10 text-crit"}`}>
      <Icon name={ok ? "check" : "x"} size={12} />
      {ok ? "Ready" : "Not set up"}
    </span>
  );
  const Head = ({ title, ok }: { title: string; ok: boolean }) => (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><h2 className="font-medium">{title}</h2><Ok ok={ok} /></div>
  );

  await ensureLogos();
  const logoClients = [...new Set(projects.filter((p) => p.active || p._count.tasks > 0).map((p) => clientOf({ clientFromTag: null }, p as never).name))].sort((x, y) => x.localeCompare(y));

  return (
    <div className="space-y-6">
      <h1 className="text-[32px] font-medium leading-[1.1] tracking-[-0.025em]">Settings</h1>
      {sp.zoho === "connected" && <div className="card p-3 text-sm text-goodText">Zoho Projects connected. The first sync has started.</div>}
      {sp.mail === "connected" && <div className="card p-3 text-sm text-goodText">Zoho Mail connected. Feedback will now be emailed to {config.mail.feedbackTo}.</div>}
      {sp.mail === "no_refresh_token" && <div className="card p-3 text-sm text-crit">Zoho didn&apos;t return a refresh token for Mail. Remove the app's access in Zoho Accounts → Connected Apps, then connect again.</div>}
      {sp.zoho === "no_refresh_token" && <div className="card p-3 text-sm text-crit">Zoho didn&apos;t return a refresh token. Remove the app's access in Zoho Accounts → Connected Apps, then connect again.</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-4 space-y-2">
          <Head title="Zoho Projects" ok={connected} />
          <p className="text-sm text-ink-2">Portal <b>{config.zoho.portalName}</b> on {config.zoho.apiBase.replace("https://", "")}. Full sync every {config.jobs.syncIntervalMin} min, plus instant updates from the webhook.</p>
          <div className="text-xs text-ink-3">Last successful sync: {lastOk ? fmtDateTime(new Date(lastOk)) : "never"}</div>
          <div className={`text-xs ${canWrite ? "text-goodText" : "text-warnText"}`}>{canWrite ? "Can post comments to Zoho" : "Read-only connection: click Reconnect so replies and follow-ups reach Zoho"}</div>
          <div className={`text-xs ${contractsErr ? "text-warnText" : "text-ink-3"}`}>
            Zoho Contracts (read-only): {contractsErr ? contractsErr : contractsOk ? `${contractCount} contracts, read ${fmtDateTime(new Date(contractsOk))}` : "not read yet"} · {mappedProjects} project{mappedProjects === 1 ? "" : "s"} with a Contract ID
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {zohoConfigured() ? <a href="/api/auth/login?purpose=connect" className="btn"><Icon name="refresh" size={15} />{connected ? "Reconnect" : "Connect Zoho Projects"}</a> : <span className="text-xs text-crit">Set ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET first</span>}
            {connected && <form action={syncNow}><button className="btn btn-primary"><Icon name="refresh" size={15} />Sync now</button></form>}
          </div>
        </div>
        <div className="card p-4 space-y-2">
          <Head title="Zoho webhook" ok={Boolean(config.zoho.webhookSecret)} />
          <p className="text-sm text-ink-2">In Zoho Projects → Automation → Webhooks → Tasks, add this URL (POST) and append <code>task_id</code> and <code>project_id</code>, then attach it to a rule for task create/update.</p>
          <code className="block break-all rounded bg-plane p-2 text-xs">{webhookUrl}</code>
        </div>
        <div className="card p-4 space-y-2">
          <Head title="Zoho Cliq cards" ok={cliqConfigured()} />
          <p className="text-sm text-ink-2">Personal cards from the bot <b>{config.cliq.botName || "(set CLIQ_BOT_NAME)"}</b>: a red card to the task owner when a deliverable turns overdue (and to the reviewer if it&apos;s with someone for review), and a 09:30 morning card with each person&apos;s overdue and at-risk work. No shared channel. Each person needs the bot in their Cliq (open it once, or add it for the whole organisation).</p>
          {cliqConfigured() && <form action={testCliq}><button className="btn"><Icon name="send" size={15} />Send me a test card</button></form>}
          <ul className="text-xs text-ink-2 space-y-1 pt-1">
            {alerts.map((a) => <li key={a.id} className="flex items-center gap-1.5" title={a.error ?? undefined}><Icon name={a.ok ? "check" : "x"} size={12} className={a.ok ? "text-goodText" : "text-crit"} label={a.ok ? "Sent" : "Failed"} /><span className="truncate">{fmtDateTime(a.sentAt)} · {a.task.name}{!a.ok && a.error ? ` — ${a.error}` : ""}</span></li>)}
          </ul>
        </div>
        <div className="card p-4 space-y-2">
          <Head title="Feedback email" ok={mailOk} />
          <p className="text-sm text-ink-2">Feedback is emailed to <b>{config.mail.feedbackTo}</b> through Zoho Mail{mailFrom ? <> (sent from {mailFrom})</> : null}. Connect while signed in to that mailbox.</p>
          {zohoConfigured() && <a href="/api/auth/login?purpose=mail" className="btn">{mailOk ? "Reconnect Zoho Mail" : "Connect Zoho Mail"}</a>}
        </div>
      </div>

      <div>
        <div className="flex items-end justify-between mb-1">
          <h2 className="text-base font-medium flex items-center gap-2.5">Feedback</h2>
          <span className="text-xs text-ink-3">{feedback.length ? `Latest ${feedback.length}` : ""}</span>
        </div>
        <p className="text-sm text-ink-2 mb-3">Everything sent from the Feedback button. Each one is also emailed to {config.mail.feedbackTo}.</p>
        <div className="card divide-y divide-line">
          {feedback.map((f) => (
            <details key={f.id} className="p-3 text-sm">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                <span className="rounded bg-plane border border-line px-1.5 py-0.5 text-[11px] font-medium">{feedbackLabel(f.type)}</span>
                <span className="font-medium">{f.subject}</span>
                <span className="text-xs text-ink-2">{f.userName}</span>
                <span className="ml-auto text-xs text-ink-3">{fmtDateTime(f.createdAt)} · {f.emailed ? <span className="text-goodText">emailed</span> : <span className="text-crit" title={f.emailError ?? ""}>not emailed</span>}</span>
              </summary>
              <p className="mt-2 whitespace-pre-wrap text-ink-2">{f.message}</p>
              <p className="mt-1 text-xs text-ink-3">{f.userEmail}{f.page ? ` · page ${f.page}` : ""}{f.emailError ? ` · email error: ${f.emailError}` : ""}</p>
            </details>
          ))}
          {!feedback.length && <div className="p-3 text-sm text-ink-3">No feedback yet.</div>}
        </div>
      </div>

      <div>
        <h2 className="text-base font-medium mb-1 flex items-center gap-2.5">Client mapping</h2>
        <p className="text-sm text-ink-2 mb-3">Client name and type come from each Zoho project (a &quot;Client&quot; / &quot;Client Type&quot; custom field, or a <code>client:Name</code> tag). A task tagged <code>client:Name</code> is counted under that client even if it sits in an internal project. Use an override only to fix a mishap.</p>
        <div className="card overflow-x-auto">
          <table className="tbl w-full">
            <thead><tr><th>Zoho project</th><th>Tasks</th><th>From Zoho</th><th>Override name</th><th>Override type</th><th></th></tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                  <td><div className="font-medium">{p.name}</div><div className="text-xs text-ink-3">{p.active ? p.zohoStatus ?? "Active" : "Not synced (inactive)"}</div></td>
                  <td className="num">{p._count.tasks}</td>
                  <td className="text-sm">{p.zohoClientName ?? cleanProjectName(p.name)} <ClientTypeBadge type={p.clientTypeOverride ?? p.zohoClientType ?? (config.internalNames.includes((p.clientOverride ?? p.zohoClientName ?? cleanProjectName(p.name)).toLowerCase()) ? "INTERNAL" : "CLIENT")} /></td>
                  <td colSpan={3}>
                    <form action={setProjectClient} className="flex items-center gap-2">
                      <input type="hidden" name="projectId" value={p.id} />
                      <input name="clientOverride" defaultValue={p.clientOverride ?? ""} placeholder="—" className="w-48" />
                      <select name="clientType" defaultValue={p.clientTypeOverride ?? ""}>
                        <option value="">From Zoho</option><option value="CLIENT">Client</option><option value="INTERNAL">Internal</option>
                      </select>
                      <button className="btn">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
              {!projects.length && <tr><td colSpan={6} className="text-center text-ink-3 py-6">No projects yet. Connect Zoho and sync.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div id="logos" className="scroll-mt-24">
        <h2 className="text-base font-medium mb-1">Client logos</h2>
        <p className="mb-3 max-w-[70ch] text-sm text-ink-2">Shown on Clients, Reports and the contract maps. PNG, JPG or WebP up to 1 MB; a square image with a little padding looks best. A client without a logo shows its initials.</p>
        <div className="card overflow-x-auto">
          <table className="tbl w-full">
            <thead><tr><th className="w-16">Logo</th><th>Client</th><th>Source</th><th className="!text-right">Change</th></tr></thead>
            <tbody>
              {logoClients.map((name) => {
                const src = logoFor(name);
                const from = logoSource(name);
                return (
                  <tr key={name}>
                    <td>
                      {src
                        ? <img src={src} alt="" width={36} height={36} className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 ring-1 ring-line" />
                        : <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg bg-plane text-xs font-medium text-ink-2 ring-1 ring-line">{name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>}
                    </td>
                    <td className="font-medium">{name}</td>
                    <td className="text-sm text-ink-3">{from === "uploaded" ? "Uploaded" : from === "built-in" ? "Built in" : "Initials"}</td>
                    <td className="text-right"><LogoUploader client={name} uploaded={from === "uploaded"} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <h2 className="text-base font-medium mb-3 flex items-center gap-2.5">People & access</h2>
          <div className="card overflow-x-auto">
            <table className="tbl w-full">
              <thead><tr><th>Name</th><th>Email</th><th>Access</th><th></th></tr></thead>
              <caption className="caption-bottom px-3 py-2 text-left text-[11px] text-ink-3">Managers are the people in ADMIN_EMAILS (set on Railway) and get the full dashboard. Everyone else signs in with Zoho and gets a view-only dashboard: their overview, the team&apos;s boards, Clients and their own plan. Remove hides a person from the numbers and stops them signing in.</caption>
              <tbody>
                {users.filter((u) => u.active).map((u) => (
                  <tr key={u.id}>
                    <td className="font-medium">{u.name}</td>
                    <td className="max-w-[16rem] truncate text-xs text-ink-2" title={u.email}>{u.email}</td>
                    <td>
                      {config.adminEmails.includes(u.email.toLowerCase()) ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-dark"><Icon name="settings" size={12} />Manager{u.id === me.id ? " (you)" : ""}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-ink-2"><Icon name="eye" size={12} />Member · view only</span>
                      )}
                    </td>
                    <td>
                      {u.id !== me.id && (
                        <form action={setUserActive}>
                          <input type="hidden" name="userId" value={u.id} />
                          <input type="hidden" name="active" value="false" />
                          <button className="btn text-crit" aria-label={`Remove ${u.name} from the dashboard`}>Remove</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.some((u) => !u.active) && (
            <div className="mt-4">
              <div className="label mb-2">Removed from the dashboard</div>
              <p className="text-xs text-ink-2 mb-2">Hidden everywhere. Tasks assigned only to them are taken off the dashboard (numbers, Kanban, alerts and reports); on shared tasks their name is hidden. Restore brings it all back.</p>
              <div className="card divide-y divide-line">
                {users.filter((u) => !u.active).map((u) => (
                  <div key={u.id} className="flex items-center justify-between p-3 text-sm">
                    <span>{u.name} <span className="text-xs text-ink-3">{u.email}</span></span>
                    <form action={setUserActive}>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="active" value="true" />
                      <button className="btn">Restore</button>
                    </form>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div>
          <h2 className="text-base font-medium mb-3 flex items-center gap-2.5">Recent jobs</h2>
          <div className="card divide-y divide-line">
            {logs.map((l) => (
              <div key={l.id} className="flex items-start justify-between gap-3 p-3 text-sm">
                <div><span className={l.ok ? "text-goodText" : l.finishedAt ? "text-crit" : "text-ink-3"}>{l.ok ? "✓" : l.finishedAt ? "✕" : "…"}</span> <b>{l.kind}</b> <span className="text-ink-2">{l.detail}</span></div>
                <span className="text-xs text-ink-3 whitespace-nowrap">{fmtDateTime(l.startedAt)}</span>
              </div>
            ))}
            {!logs.length && <div className="p-3 text-sm text-ink-3">No jobs have run yet.</div>}
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-base font-medium mb-1 flex items-center gap-2.5">Alerts & working days</h2>
        <form action={saveSettingsAction} className="card p-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3 text-sm">
          {/* No longer shown (shared channel and plan removed); kept so saving doesn't reset them */}
          <input type="hidden" name="ccEmails" value={st.ccEmails.join(", ")} />
          <input type="hidden" name="reportRecipients" value={st.reportRecipients.join(", ")} />
          <input type="hidden" name="reportPostHour" value={st.reportPostHour} />
          <input type="hidden" name="lockWorkingDay" value={st.lockWorkingDay} />
          <input type="hidden" name="maxKeepMonths" value={st.maxKeepMonths} />
          {st.checkinEnabled && <input type="hidden" name="checkinEnabled" value="on" />}
          {st.digestEnabled && <input type="hidden" name="digestEnabled" value="on" />}
          <div className="flex gap-3">
            <label className="block">Quiet from
              <input type="number" min={0} max={23} name="quietStart" defaultValue={st.quietStart} className="mt-1 w-20" />
            </label>
            <label className="block">until
              <input type="number" min={0} max={23} name="quietEnd" defaultValue={st.quietEnd} className="mt-1 w-20" />
            </label>
          </div>
          <fieldset className="space-y-1">
            <legend className="mb-1">Cliq cards</legend>
            <label className="flex items-start gap-2"><input type="checkbox" name="alertsEnabled" defaultChecked={st.alertsEnabled} className="mt-1" /> <span>Personal cards: overdue (instant, red) and the 09:30 morning card (overdue red, at risk orange)</span></label>
          </fieldset>

          <fieldset>
            <legend className="mb-1">Working days</legend>
            <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="workingDays" value={i} defaultChecked={st.workingDays.includes(i)} />{d}</label>)}</div>
          </fieldset>
          <div className="flex gap-3">
            <label className="block">Workload green ≤
              <input type="number" min={1} name="workloadGreen" defaultValue={st.workloadGreen} className="mt-1 w-20" />
            </label>
            <label className="block">amber ≤
              <input type="number" min={1} name="workloadAmber" defaultValue={st.workloadAmber} className="mt-1 w-20" />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="block">Zoho status for Backlog
              <input name="backlogStatusName" defaultValue={st.backlogStatusName} className="mt-1 w-44" />
            </label>
            <label className="block">Zoho status for Close
              <input name="closedStatusName" defaultValue={st.closedStatusName} className="mt-1 w-44" />
            </label>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" name="includeRatingsInClientPdf" defaultChecked={st.includeRatingsInClientPdf} /> Include ratings in client PDF</label>
          <div className="md:col-span-2 xl:col-span-3"><button className="btn btn-primary">Save settings</button></div>
        </form>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h2 className="text-base font-medium mb-1 flex items-center gap-2.5">Cliq mapping</h2>
          <p className="text-sm text-ink-2 mb-3">Alerts @mention people by their Zoho email. If someone&apos;s Cliq address is different, set it here.</p>
          <div className="card divide-y divide-line">
            {users.filter((u) => u.active).map((u) => (
              <form key={u.id} action={setCliqEmail} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
                <input type="hidden" name="userId" value={u.id} />
                <span className="w-40 truncate font-medium">{u.name}</span>
                <span className="text-xs text-ink-3 w-48 truncate">{u.email}</span>
                <input name="cliqEmail" defaultValue={u.cliqEmail ?? ""} placeholder="same as Zoho" className="flex-1 min-w-40" />
                <button className="btn">Save</button>
              </form>
            ))}
          </div>
        </div>
        <div>
          <h2 className="text-base font-medium mb-1 flex items-center gap-2.5">Recurring deliverables</h2>
          <p className="text-sm text-ink-2 mb-3">Monthly retainer work (e.g. &quot;Google Ads Maintenance&quot;, &quot;4 Blogs&quot;). Any task in the project whose name contains the title is always planned.</p>
          <form action={addRecurring} className="card p-3 flex flex-wrap gap-2 text-sm">
            <select name="projectId" required defaultValue="" className="min-w-44">
              <option value="" disabled>Project…</option>
              {projects.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input name="title" required minLength={3} placeholder="Title, e.g. Google Ads Maintenance" className="flex-1 min-w-48" />
            <select name="ownerUserId" defaultValue="">
              <option value="">Owner (optional)</option>
              {users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <input type="number" name="dayOfMonth" min={1} max={31} defaultValue={28} className="w-20" aria-label="Due day of month" />
            <button className="btn btn-primary">Add</button>
          </form>
          <div className="mt-2 card divide-y divide-line">
            {templates.map((t) => (
              <form key={t.id} action={toggleRecurring} className={`flex items-center gap-2 p-2.5 text-sm ${t.active ? "" : "opacity-50"}`}>
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="active" value={t.active ? "false" : "true"} />
                <span className="flex-1">{t.title} <span className="text-ink-3">· {projectName.get(t.projectId)} · due day {t.dayOfMonth}</span></span>
                <button className="btn">{t.active ? "Turn off" : "Turn on"}</button>
              </form>
            ))}
            {!templates.length && <div className="p-3 text-sm text-ink-3">No recurring deliverables yet.</div>}
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-base font-medium mb-3 flex items-center gap-2.5">Audit log</h2>
        <div className="card divide-y divide-line">
          {auditRows.map((a) => (
            <div key={a.id} className="grid gap-x-4 gap-y-0.5 p-3 text-sm sm:grid-cols-[9.5rem_minmax(0,1fr)]">
              <span className="num text-xs text-ink-3 sm:pt-0.5">{fmtDateTime(a.at)}</span>
              <span className="min-w-0"><b className="font-medium">{a.actor}</b> <span className="text-ink-2">{auditText(a.action, a.detail as Record<string, unknown> | null)}</span></span>
            </div>
          ))}
          {!auditRows.length && <div className="p-3 text-sm text-ink-3">Nothing logged yet.</div>}
        </div>
      </div>
    </div>
  );
}
