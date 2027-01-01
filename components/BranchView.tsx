"use client";
/* eslint-disable @next/next/no-img-element */
// The contract map: a contract grows branches to its service orders and obligations; an obligation
// branches to its parent task, and a parent task to its subtasks. Cards open up on hover to show
// their details and links. Everything is read-only.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { BranchContract, BranchObligation, BranchTree, TaskLite } from "@/lib/branch";
import { Icon, type IconName } from "./Icon";

type Kind = "root" | "order" | "ob" | "task" | "child";
// Each kind has its own muted colour (stripe, tint, label, branch line); status keeps its own colours
// on the dots (green completed, blue in progress, red overdue, grey not started).
const KIND_LABEL: Record<Kind, string> = { root: "Contract", order: "Service order", ob: "Obligation", task: "Parent task", child: "Subtask" };
const SLOT: Record<Kind, { w: number; h: number }> = {
  root: { w: 264, h: 176 },
  order: { w: 236, h: 132 },
  ob: { w: 268, h: 62 },
  task: { w: 268, h: 62 },
  child: { w: 280, h: 62 },
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const people = (xs: string[]) => (xs.length ? xs.join(", ") : "—");
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

type Edge = { id: string; from: string; to: string; kind: Kind; down?: boolean; delay: number };
type Path = Edge & { d: string };
type SubState = { state: "loading" } | { state: "ok"; items: TaskLite[] } | { state: "error"; message: string };

/* ---------- a card that opens in place on hover (its details push the cards below down) ---------- */
type HotFn = (id: string | null, from?: string) => void;
function Node({
  id,
  kind,
  title,
  face,
  details,
  open,
  onToggle,
  register,
  delay,
  label,
  dashed,
  hot,
  onHot,
}: {
  id: string;
  kind: Kind;
  title: string;
  face?: React.ReactNode;
  details: React.ReactNode;
  open?: boolean;
  onToggle?: () => void;
  register: (id: string, el: HTMLElement | null) => void;
  delay: number;
  label: string;
  dashed?: boolean;
  hot: boolean;
  onHot: HotFn;
}) {
  const s = SLOT[kind];
  return (
    <div
      ref={(el) => register(id, el)}
      className={`bslot breveal ${hot ? "is-hot" : ""} ${open ? "is-open" : ""} ${dashed ? "is-dashed" : ""} ${kind === "root" ? "is-root" : ""}`}
      data-kind={kind}
      style={{ ["--w" as string]: `${s.w}px`, ["--h" as string]: `${s.h}px`, ["--d" as string]: `${delay}ms` }}
      onPointerEnter={(e) => e.pointerType !== "touch" && onHot(id)}
      onPointerLeave={(e) => e.pointerType !== "touch" && onHot(null, id)}
      onFocus={(e) => (e.target as HTMLElement).matches(":focus-visible") && onHot(id)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as globalThis.Node | null) && onHot(null, id)}
    >
      <div className="bcard">
        <button
          type="button"
          className="bface"
          onClick={onToggle}
          aria-expanded={onToggle ? Boolean(open) : undefined}
          aria-label={label}
          disabled={!onToggle}
          title={title}
        >
          {kind !== "root" && <span className="bkind">{KIND_LABEL[kind]}</span>}
          {face ?? <span className="line-clamp-2 text-[13px] font-medium leading-snug">{title}</span>}
          {onToggle && <span className="bchev" aria-hidden><Icon name="arrowRight" size={12} /></span>}
        </button>
        <div className="bmore">
          <div inert={!hot}>
            <div className="bmore-in">{details}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- small building blocks for the details panels ---------- */
function Row({ icon, k, v }: { icon: IconName; k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[12px]">
      <Icon name={icon} size={12} className="mt-0.5 shrink-0 text-ink-3" />
      <span className="w-20 shrink-0 text-ink-3">{k}</span>
      <span className="min-w-0 text-ink">{v}</span>
    </div>
  );
}
function Out({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="blink" onClick={(e) => e.stopPropagation()}>
      {children}
      <Icon name="external" size={12} />
    </a>
  );
}
function StatusPill({ s, closed }: { s: string; closed?: boolean }) {
  const t = s.toLowerCase();
  const tone = closed || /complet|done|closed/.test(t) ? "ok" : /progress|review|qa/.test(t) ? "go" : /block|wait|hold/.test(t) ? "bad" : /schedul/.test(t) ? "soft" : "idle";
  return <span className={`bpill is-${tone}`}>{titleCase(s)}</span>;
}
function Hint({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-3"><Icon name="arrowRight" size={11} />{children}</p>;
}

function ContractDetails({ c, kind }: { c: BranchContract; kind: "root" | "order" }) {
  const done = c.obligations.filter((o) => o.status === "COMPLETED").length;
  return (
    <div className="space-y-1.5 px-4 pb-4 pt-3">
      <div className="text-[15px] font-medium leading-snug text-ink">{c.title}</div>
      <div className="mb-2 flex flex-wrap gap-1.5"><StatusPill s={c.status === "DRAFT COMPLETED" ? "Draft ready" : c.status} /><span className="bpill is-soft">{c.type}</span></div>
      <Row icon="building" k="Counterparty" v={c.counterparty} />
      <Row icon="user" k="Owner" v={c.owner} />
      <Row icon="calendar" k="Created" v={c.createdOn} />
      {c.amount && <Row icon="diamond" k="Amount" v={c.amount} />}
      <Row icon="layers" k="Obligations" v={`${c.obligations.length} · ${done} completed`} />
      <Row icon="file" k="Contract ID" v={<span className="font-mono text-[11px]">{c.id}</span>} />
      <div className="pt-2"><Out href={c.url}>Open contract in Zoho Contracts</Out></div>
      {kind === "order" && <Hint>Its obligations branch out to the right.</Hint>}
    </div>
  );
}

function ObligationDetails({ o }: { o: BranchObligation }) {
  return (
    <div className="space-y-1.5 px-4 pb-4 pt-3">
      <div className="mb-2 flex flex-wrap gap-1.5"><StatusPill s={o.status} />{o.overdueTask && <span className="bpill is-bad">Overdue task</span>}</div>
      <Row icon="layers" k="Type" v={o.category} />
      <Row icon={o.recurrence === "Recurring" ? "refresh" : "diamond"} k="Repeats" v={`${o.recurrence}${o.dueNo ? ` · ${o.dueNo.replace("DUE ", "due ")}` : ""}`} />
      <Row icon="calendar" k="Due" v={o.due ?? "Not scheduled yet"} />
      <Row icon="user" k="Owner" v={o.owner} />
      <Row icon="flag" k="Priority" v={o.priority} />
      {o.desc && <p className="pt-1 text-[12px] leading-relaxed text-ink-2">{o.desc}</p>}
      {o.task && (
        <Row
          icon="layers"
          k="Task"
          v={o.linkedBy === "tag" ? (o.monthly > 1 ? `Linked by its tag · ${o.monthly} monthly tasks, latest shown` : "Linked by its tag") : "Matched by name (older task)"}
        />
      )}
      <div className="pt-2"><Out href={o.zohoUrl}>Open obligation in Zoho Contracts</Out></div>
      <Hint>{o.task ? "Click the card to branch to its task." : "No task in Zoho Projects for this obligation yet."}</Hint>
    </div>
  );
}

function TaskDetails({ t, child }: { t: TaskLite; child?: boolean }) {
  return (
    <div className="space-y-1.5 px-4 pb-4 pt-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <StatusPill s={t.status} closed={t.closed} />
        {t.key && <span className="font-mono text-[11px] text-ink-3">{t.key}</span>}
      </div>
      <Row icon="user" k="Owner" v={people(t.owners)} />
      <Row icon="users" k="Assignee" v={people(t.assignees)} />
      <Row icon="calendar" k="Start" v={fmt(t.start)} />
      <Row icon="clock" k="Deadline" v={fmt(t.due)} />
      <div className="flex items-center gap-2 pt-1 text-[11px] text-ink-3">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[.08]"><span className="block h-full rounded-full bg-brand" style={{ width: `${t.pct}%` }} /></span>
        <span className="num">{t.pct}%</span>
      </div>
      {t.description && <p className="line-clamp-6 pt-1 text-[12px] leading-relaxed text-ink-2">{t.description}</p>}
      <div className="pt-2"><Out href={t.url}>Open {child ? "subtask" : "task"} in Zoho Projects</Out></div>
      {!child && <Hint>Click the card to branch to its subtasks.</Hint>}
    </div>
  );
}

/* ---------- the map ---------- */
export default function BranchView({ tree, demo, title, summary, backHref }: { tree: BranchTree; demo: boolean; title: string; summary: string; backHref: string }) {
  const { root, orders } = tree;
  const groups = useMemo(() => [{ c: root, order: false }, ...orders.map((c) => ({ c, order: true }))], [root, orders]);
  const allObs = useMemo(() => groups.flatMap((g) => g.c.obligations), [groups]);

  const [openOb, setOpenOb] = useState<Set<string>>(new Set());
  const [openTask, setOpenTask] = useState<Set<string>>(new Set());
  const [subs, setSubs] = useState<Record<string, SubState>>({});
  const [paths, setPaths] = useState<Path[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [fresh, setFresh] = useState<Set<string>>(new Set()); // edges added by a click (get a light pulse)
  // One card open at a time. A short dwell before opening; moving straight to another card swaps
  // them in the same motion, so the card under the pointer never jumps away from it.
  const [hot, setHotId] = useState<string | null>(null);
  // Full-screen view: back goes to where you came from (or Clients); Esc does the same.
  const router = useRouter();
  const goBack = useCallback(() => {
    if (window.history.length > 1 && document.referrer.startsWith(location.origin)) router.back();
    else router.push(backHref);
  }, [router, backHref]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("input,textarea,select")) goBack(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [goBack]);

  // Drag the empty canvas to move around (mouse and pen; touch scrolls natively)
  const drag = useRef<{ x: number; y: number; l: number; t: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const onPanStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".bslot, button, a, input, select")) return;
    const w = wrap.current!;
    drag.current = { x: e.clientX, y: e.clientY, l: w.scrollLeft, t: w.scrollTop, moved: false };
    w.setPointerCapture(e.pointerId);
  };
  const onPanMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!d.moved) { d.moved = true; setPanning(true); }
    wrap.current!.scrollLeft = d.l - dx;
    wrap.current!.scrollTop = d.t - dy;
  };
  const onPanEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setPanning(false);
    wrap.current?.releasePointerCapture?.(e.pointerId);
  };
  const recenter = () => {
    const w = wrap.current, r = els.current.get("root");
    if (!w || !r) return;
    const wb = w.getBoundingClientRect(), rb = r.getBoundingClientRect();
    w.scrollTo({ left: w.scrollLeft + rb.left - wb.left - 48, top: w.scrollTop + rb.top - wb.top + rb.height / 2 - wb.height / 2, behavior: "smooth" });
  };

  const hotTimer = useRef<number | undefined>(undefined);
  const onHot = useCallback<HotFn>((id, from) => {
    window.clearTimeout(hotTimer.current);
    if (id) hotTimer.current = window.setTimeout(() => setHotId(id), 140);
    else hotTimer.current = window.setTimeout(() => setHotId((h) => (h === from ? null : h)), 260);
  }, []);
  useEffect(() => () => window.clearTimeout(hotTimer.current), []);

  const wrap = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const ro = useRef<ResizeObserver | null>(null);
  const register = useCallback((id: string, el: HTMLElement | null) => {
    const prev = els.current.get(id);
    if (prev && prev !== el) ro.current?.unobserve(prev);
    if (el) {
      els.current.set(id, el);
      ro.current?.observe(el);
    } else els.current.delete(id);
  }, []);

  // Entrance timings: the contract first, then its branches one after another (capped)
  const T = useMemo(() => {
    const t = new Map<string, number>();
    let i = 0;
    t.set("root", 0);
    for (const o of root.obligations) t.set(`ob:${o.id}`, 420 + Math.min(i++, 8) * 70);
    let j = 0;
    for (const c of orders) {
      const base = 420 + Math.min(i, 8) * 70 + 120 + j++ * 160;
      t.set(`order:${c.slug}`, base);
      c.obligations.forEach((o, k) => t.set(`ob:${o.id}`, base + 260 + k * 70));
    }
    return t;
  }, [root, orders]);

  const edges = useMemo(() => {
    const out: Edge[] = [];
    for (const o of root.obligations) out.push({ id: `root>${o.id}`, from: "root", to: `ob:${o.id}`, kind: "ob", delay: (T.get(`ob:${o.id}`) ?? 0) - 300 });
    for (const c of orders) {
      out.push({ id: `root>${c.slug}`, from: "root", to: `order:${c.slug}`, kind: "order", down: true, delay: (T.get(`order:${c.slug}`) ?? 0) - 300 });
      for (const o of c.obligations) out.push({ id: `${c.slug}>${o.id}`, from: `order:${c.slug}`, to: `ob:${o.id}`, kind: "ob", delay: (T.get(`ob:${o.id}`) ?? 0) - 300 });
    }
    for (const o of allObs) {
      if (!openOb.has(o.id)) continue;
      out.push({ id: `${o.id}>task`, from: `ob:${o.id}`, to: `task:${o.id}`, kind: "task", delay: 0 });
      if (o.task && openTask.has(o.id)) {
        const s = subs[o.task.id];
        const kids = s?.state === "ok" ? s.items.map((x) => x.id) : s?.state === "loading" ? ["sk0", "sk1", "sk2"] : ["msg"];
        if (s?.state === "ok" && !s.items.length) kids.splice(0, kids.length, "msg");
        kids.forEach((k, n) => out.push({ id: `${o.id}>${k}`, from: `task:${o.id}`, to: `child:${o.id}:${k}`, kind: "child", delay: n * 60 }));
      }
    }
    return out;
  }, [root, orders, allObs, openOb, openTask, subs, T]);

  // Draw the curves between the cards (recomputed whenever the layout moves)
  const measure = useCallback(() => {
    const w = wrap.current;
    if (!w) return;
    const o = w.getBoundingClientRect();
    const next: Path[] = [];
    for (const e of edges) {
      const a = els.current.get(e.from);
      const b = els.current.get(e.to);
      if (!a || !b) continue;
      // Lines attach to a card's face, so they stay put while its details open below it
      const face = (el: HTMLElement) => (el.querySelector(".bface") as HTMLElement | null) ?? el;
      const ra = (e.down ? a : face(a)).getBoundingClientRect();
      const rb = face(b).getBoundingClientRect();
      const tx = rb.left - o.left + w.scrollLeft - 6;
      const ty = rb.top + rb.height / 2 - o.top + w.scrollTop;
      let d: string;
      if (e.down) {
        const sx = ra.left + ra.width / 2 - o.left + w.scrollLeft;
        const sy = face(a).getBoundingClientRect().bottom - o.top + w.scrollTop;
        d = `M ${sx} ${sy} C ${sx} ${ty}, ${sx + (tx - sx) * 0.25} ${ty}, ${tx} ${ty}`;
      } else {
        const sx = ra.right - o.left + w.scrollLeft;
        const sy = ra.top + ra.height / 2 - o.top + w.scrollTop;
        const dx = Math.max(36, (tx - sx) * 0.5);
        d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
      }
      next.push({ ...e, d });
    }
    setPaths(next);
    setBox({ w: w.scrollWidth, h: w.scrollHeight });
  }, [edges]);

  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const w = wrap.current;
    if (!w) return;
    let raf = 0;
    const obs = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    ro.current = obs;
    obs.observe(w);
    if (w.firstElementChild) obs.observe(w.firstElementChild);
    els.current.forEach((el) => obs.observe(el));
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect();
      ro.current = null;
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const markFresh = (ids: string[]) => {
    setFresh((f) => new Set([...f, ...ids]));
    window.setTimeout(() => setFresh((f) => new Set([...f].filter((x) => !ids.includes(x)))), 1200);
  };

  const toggleOb = (o: BranchObligation) => {
    setOpenOb((s) => {
      const n = new Set(s);
      if (n.has(o.id)) {
        n.delete(o.id);
        setOpenTask((t) => { const m = new Set(t); m.delete(o.id); return m; });
      } else {
        n.add(o.id);
        markFresh([`${o.id}>task`]);
      }
      return n;
    });
  };

  const loadSubs = useCallback(async (taskId: string) => {
    setSubs((s) => ({ ...s, [taskId]: { state: "loading" } }));
    try {
      const r = await fetch(`/api/branch/subtasks/${encodeURIComponent(taskId)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error ?? "Couldn't read subtasks.");
      setSubs((s) => ({ ...s, [taskId]: { state: "ok", items: j.subtasks as TaskLite[] } }));
    } catch (e: any) {
      setSubs((s) => ({ ...s, [taskId]: { state: "error", message: String(e?.message ?? e) } }));
    }
  }, []);

  const toggleTask = (o: BranchObligation) => {
    if (!o.task) return;
    const t = o.task;
    setOpenTask((s) => {
      const n = new Set(s);
      if (n.has(o.id)) n.delete(o.id);
      else {
        n.add(o.id);
        if (!subs[t.id] || subs[t.id]!.state === "error") void loadSubs(t.id);
      }
      return n;
    });
  };
  // New subtask edges get the light pulse once they arrive
  useEffect(() => {
    const ids = paths.filter((p) => p.kind === "child" && !p.id.endsWith(">sk0") && !p.id.endsWith(">sk1") && !p.id.endsWith(">sk2")).map((p) => p.id);
    const unseen = ids.filter((x) => !seenChild.current.has(x));
    if (unseen.length) {
      unseen.forEach((x) => seenChild.current.add(x));
      markFresh(unseen);
    }
  }, [paths]);
  const seenChild = useRef(new Set<string>());

  const openAll = () => {
    setOpenOb(new Set(allObs.map((o) => o.id)));
    markFresh(allObs.map((o) => `${o.id}>task`));
  };
  const foldAll = () => {
    setOpenOb(new Set());
    setOpenTask(new Set());
  };

  /* rows: one per obligation (a contract with none still gets a row) */
  type RowT = { o: BranchObligation | null; group: number };
  const rows: RowT[] = [];
  groups.forEach((g, gi) => {
    if (!g.c.obligations.length) rows.push({ o: null, group: gi });
    g.c.obligations.forEach((o) => rows.push({ o, group: gi }));
  });
  const span = (gi: number) => {
    const first = rows.findIndex((r) => r.group === gi);
    const n = rows.filter((r) => r.group === gi).length;
    return { start: first + 1, end: first + 1 + n };
  };
  const hasOrders = orders.length > 0;

  return (
    <div className="bshade fixed inset-0 z-40 flex p-2 sm:p-3" role="dialog" aria-modal="true" aria-label={`${title} contract map`}>
     <div className="bframe flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      {/* top bar: back, title, legend, actions */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={goBack} className="btn !min-h-[32px] !px-2.5" aria-label="Back to Clients (Esc)" title="Back (Esc)">
            <Icon name="arrowRight" size={14} className="rotate-180" />Back
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-medium leading-tight">{title}</h1>
            <p className="truncate text-xs text-ink-3" title={summary}>{summary}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <ul className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2 md:flex" aria-label="Status key">
            <li className="inline-flex items-center gap-1.5"><span className="bdot !mt-0 is-ok" />Completed</li>
            <li className="inline-flex items-center gap-1.5"><span className="bdot !mt-0 is-go" />In progress</li>
            <li className="inline-flex items-center gap-1.5"><span className="bdot !mt-0 is-bad" />Task overdue</li>
            <li className="inline-flex items-center gap-1.5"><span className="bdot !mt-0" />Not started or scheduled</li>
          </ul>
          <div className="flex gap-1.5">
            <button type="button" className="btn !min-h-[32px] text-[13px]" onClick={openAll}><Icon name="layers" size={13} />Branch all</button>
            <button type="button" className="btn !min-h-[32px] text-[13px]" onClick={foldAll}><Icon name="minus" size={13} />Fold all</button>
            <button type="button" className="btn btn-icon !min-h-[32px] !w-8" onClick={recenter} aria-label="Back to the contract" title="Back to the contract"><Icon name="target" size={14} /></button>
          </div>
        </div>
      </div>

      <div
        ref={wrap}
        className={`bmap ${panning ? "is-panning" : ""}`}
        role="region"
        aria-label={`Contract map for ${tree.client}. Drag the background to move around.`}
        onPointerDown={onPanStart}
        onPointerMove={onPanMove}
        onPointerUp={onPanEnd}
        onPointerCancel={onPanEnd}
      >
        <div
          className="relative m-auto grid w-max shrink-0 items-center gap-x-[128px] gap-y-4"
          style={{ gridTemplateColumns: `auto ${hasOrders ? "auto" : "0px"} auto auto auto`, gridAutoRows: "minmax(60px, auto)" }}
        >
          {/* contract */}
          <div style={{ gridColumn: 1, gridRow: `${span(0).start} / ${span(0).end}` }} className="self-center">
            <Node hot={hot === "root"} onHot={onHot}
              id="root"
              kind="root"
              title={root.title}
              register={register}
              delay={0}
              label={`${root.title}. Hover for details.`}
              face={
                <span className="flex h-full w-full flex-col text-left">
                  <span className="flex items-center gap-2 text-[11px] text-ink-3">
                    <img src="/logo-mark.png" alt="" className="h-3.5 w-auto" />{root.type}
                  </span>
                  <span className="mt-2 line-clamp-2 text-[15px] font-medium leading-snug text-ink">{root.title}</span>
                  <span className="mt-1 text-[12px] text-ink-3">{root.status === "DRAFT COMPLETED" ? "Draft ready" : titleCase(root.status)} · {root.createdOn}</span>
                  <span className="mt-auto">
                    {(() => {
                      const all = [...root.obligations, ...orders.flatMap((c) => c.obligations)];
                      const done = all.filter((o) => o.status === "COMPLETED").length;
                      return (
                        <>
                          <span className="flex justify-between text-[12px] text-ink-2"><span>{all.length} obligation{all.length === 1 ? "" : "s"}</span><span className="num">{done} done</span></span>
                          <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-ink/[.08]"><span className="block h-full rounded-full bg-[var(--st-done)]" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} /></span>
                        </>
                      );
                    })()}
                  </span>
                </span>
              }
              details={<ContractDetails c={root} kind="root" />}
            />
          </div>

          {/* service orders */}
          {orders.map((c, k) => {
            const sp = span(k + 1);
            return (
              <div key={c.slug} style={{ gridColumn: 2, gridRow: `${sp.start} / ${sp.end}` }} className="self-center">
                <Node hot={hot === `order:${c.slug}`} onHot={onHot}
                  id={`order:${c.slug}`}
                  kind="order"
                  title={c.title}
                  register={register}
                  delay={T.get(`order:${c.slug}`) ?? 0}
                  label={`${c.title}. Hover for details.`}
                  face={
                    <span className="flex h-full w-full flex-col text-left">
                      <span className="text-[13px] font-medium text-ink">{c.type === "Service Order" ? `Service order #${k + 1}` : c.type}</span>
                      <span className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-2">{c.title}</span>
                      <span className="mt-auto flex items-center gap-2 text-[11px] text-ink-3">{c.amount && <span className="num">{c.amount}</span>}<span>{c.obligations.length} obligation{c.obligations.length === 1 ? "" : "s"}</span></span>
                    </span>
                  }
                  details={<ContractDetails c={c} kind="order" />}
                />
              </div>
            );
          })}

          {/* obligations, parent tasks, subtasks */}
          {rows.map((r, i) => {
            if (!r.o) return <div key={`empty-${i}`} style={{ gridColumn: 3, gridRow: i + 1 }} className="text-[12px] text-ink-3">No obligations on this contract yet.</div>;
            const o = r.o;
            const obOpen = openOb.has(o.id);
            const tOpen = openTask.has(o.id);
            const st = o.task ? subs[o.task.id] : undefined;
            return (
              <div key={o.id} style={{ display: "contents" }}>
                <div style={{ gridColumn: 3, gridRow: i + 1 }} className="self-center">
                  <Node hot={hot === `ob:${o.id}`} onHot={onHot}
                    id={`ob:${o.id}`}
                    kind="ob"
                    title={o.title}
                    register={register}
                    delay={T.get(`ob:${o.id}`) ?? 0}
                    open={obOpen}
                    onToggle={() => toggleOb(o)}
                    label={`Obligation: ${o.title}, ${titleCase(o.status)}. ${obOpen ? "Fold its task" : "Branch to its task"}.`}
                    face={
                      <span className="flex w-full items-start gap-2 text-left">
                        <span className={`bdot is-${o.status === "COMPLETED" ? "ok" : o.status === "IN PROGRESS" ? "go" : o.overdueTask ? "bad" : "idle"}`} aria-hidden />
                        <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{o.title}</span>
                      </span>
                    }
                    details={<ObligationDetails o={o} />}
                  />
                </div>
                {obOpen && (
                  <div style={{ gridColumn: 4, gridRow: i + 1 }} className="self-center">
                    {o.task ? (
                      <Node hot={hot === `task:${o.id}`} onHot={onHot}
                        id={`task:${o.id}`}
                        kind="task"
                        title={o.task.name}
                        register={register}
                        delay={260}
                        open={tOpen}
                        onToggle={() => toggleTask(o)}
                        label={`Parent task: ${o.task.name}. ${tOpen ? "Fold its subtasks" : "Branch to its subtasks"}.`}
                        face={
                          <span className="flex w-full flex-col text-left">
                            <span className="line-clamp-1 text-[13px] font-medium text-ink">{o.task.name}</span>
                            <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-3">{o.task.key && <span className="font-mono">{o.task.key}</span>}<span>{o.task.status}</span></span>
                          </span>
                        }
                        details={<TaskDetails t={o.task} />}
                      />
                    ) : (
                      <Node hot={hot === `task:${o.id}`} onHot={onHot}
                        id={`task:${o.id}`}
                        kind="task"
                        title="No task linked yet"
                        register={register}
                        delay={260}
                        dashed
                        label="No Zoho task linked to this obligation yet."
                        face={<span className="text-left text-[12px] text-ink-3">No task linked yet</span>}
                        details={
                          <div className="px-4 pb-4 pt-3 text-[12px] leading-relaxed text-ink-2">
                            No task in the client&apos;s Zoho project carries this obligation yet. When the obligation sync creates it (tagged with this obligation), it appears here after the next sync.
                          </div>
                        }
                      />
                    )}
                  </div>
                )}
                {obOpen && o.task && tOpen && (
                  <div style={{ gridColumn: 5, gridRow: i + 1 }} className="flex flex-col gap-3 self-center py-1">
                    {!st || st.state === "loading" ? (
                      ["sk0", "sk1", "sk2"].map((k, n) => (
                        <div key={k} ref={(el) => register(`child:${o.id}:${k}`, el)} className="bskel breveal" style={{ width: SLOT.child.w, height: SLOT.child.h, ["--d" as string]: `${200 + n * 60}ms` }} aria-hidden />
                      ))
                    ) : st.state === "error" ? (
                      <Node hot={hot === `child:${o.id}:msg`} onHot={onHot} id={`child:${o.id}:msg`} kind="child" title="Couldn't load subtasks" register={register} delay={200} dashed label="Couldn't load subtasks from Zoho" face={<span className="text-[12px] text-ink-2">Couldn&apos;t load subtasks</span>} details={<div className="px-4 pb-4 pt-3 text-[12px] text-ink-2">{st.message} <button type="button" className="ml-1 underline" onClick={() => void loadSubs(o.task!.id)}>Try again</button></div>} />
                    ) : !st.items.length ? (
                      <Node hot={hot === `child:${o.id}:msg`} onHot={onHot} id={`child:${o.id}:msg`} kind="child" title="No subtasks" register={register} delay={200} dashed label="This task has no subtasks in Zoho" face={<span className="text-[12px] text-ink-3">No subtasks in Zoho</span>} details={<div className="px-4 pb-4 pt-3 text-[12px] text-ink-2">This task has no subtasks in Zoho Projects.</div>} />
                    ) : (
                      st.items.map((c, n) => (
                        <Node hot={hot === `child:${o.id}:${c.id}`} onHot={onHot}
                          key={c.id}
                          id={`child:${o.id}:${c.id}`}
                          kind="child"
                          title={c.name}
                          register={register}
                          delay={240 + n * 70}
                          label={`Subtask: ${c.name}. Hover for details.`}
                          face={
                            <span className="flex w-full flex-col text-left">
                              <span className="line-clamp-1 text-[13px] font-medium text-ink">{c.name}</span>
                              <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-3"><span className={`bdot is-${c.closed ? "ok" : /progress/i.test(c.status) ? "go" : "idle"}`} aria-hidden />{c.status}{c.due && <span className="num">· {fmt(c.due)}</span>}</span>
                            </span>
                          }
                          details={<TaskDetails t={c} child />}
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* branches */}
        <svg className="pointer-events-none absolute left-0 top-0" width={box.w} height={box.h} aria-hidden>
          <defs>
            {(["root", "order", "ob", "task", "child"] as Kind[]).map((k) => (
              <marker key={k} id={`arrow-${k}`} data-kind={k} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" className="bhead-fill" /></marker>
            ))}
            <marker id="arrow-hot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" className="bhead-fill is-hot" /></marker>
          </defs>
          {paths.map((p) => {
            const lit = !!hot && (p.from === hot || p.to === hot);
            return (
              <g key={p.id} className={lit ? "is-hot" : undefined} data-kind={p.kind}>
                <path d={p.d} className="bline" pathLength={1} style={{ animationDelay: `${Math.max(0, p.delay)}ms` }} />
                <path d={p.d} className="bhead" markerEnd={`url(#${lit ? "arrow-hot" : `arrow-${p.kind}`})`} style={{ animationDelay: `${Math.max(0, p.delay) + 520}ms` }} />
              </g>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute left-0 top-0" style={{ width: box.w, height: box.h }} aria-hidden>
          {paths.filter((p) => fresh.has(p.id)).map((p) => (
            <span key={`pulse-${p.id}`} className="bpulse" style={{ offsetPath: `path("${p.d}")` }} />
          ))}
        </div>
      </div>
      <p className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
        Drag the background to move around · hover a card for details · click a card to grow its next branch · read-only copy of Zoho Contracts and Projects{demo ? " · subtasks are sample data in demo mode" : ""}
      </p>
     </div>
    </div>
  );
}
