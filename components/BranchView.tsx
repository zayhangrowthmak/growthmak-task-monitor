"use client";
/* eslint-disable @next/next/no-img-element */
// The contract map: a contract grows branches to its service orders and obligations; an obligation
// branches to its parent task, and a parent task to its subtasks. Cards open up on hover to show
// their details and links. Everything is read-only.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BranchContract, BranchObligation, BranchTree, TaskLite } from "@/lib/branch";
import { Icon, type IconName } from "./Icon";

type Kind = "root" | "order" | "ob" | "task" | "child";
const COLOR: Record<Kind, string> = { root: "#3fb27f", order: "#2fa3a3", ob: "#e0973a", task: "#8b7cf6", child: "#3fb8b0" };
const SLOT: Record<Kind, { w: number; h: number }> = {
  root: { w: 212, h: 300 },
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
      style={{ ["--w" as string]: `${s.w}px`, ["--h" as string]: `${s.h}px`, ["--c" as string]: COLOR[kind], ["--d" as string]: `${delay}ms` }}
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
      <Icon name={icon} size={12} className="mt-0.5 shrink-0 text-white/45" />
      <span className="w-20 shrink-0 text-white/50">{k}</span>
      <span className="min-w-0 text-white/90">{v}</span>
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
  return <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/45"><Icon name="arrowRight" size={11} />{children}</p>;
}

function ContractDetails({ c, kind }: { c: BranchContract; kind: "root" | "order" }) {
  const done = c.obligations.filter((o) => o.status === "COMPLETED").length;
  return (
    <div className="space-y-1.5 px-4 pb-4 pt-3">
      <div className="text-[15px] font-semibold leading-snug text-white">{c.title}</div>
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
      {o.desc && <p className="pt-1 text-[12px] leading-relaxed text-white/75">{o.desc}</p>}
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
        {t.key && <span className="font-mono text-[11px] text-white/50">{t.key}</span>}
      </div>
      <Row icon="user" k="Owner" v={people(t.owners)} />
      <Row icon="users" k="Assignee" v={people(t.assignees)} />
      <Row icon="calendar" k="Start" v={fmt(t.start)} />
      <Row icon="clock" k="Deadline" v={fmt(t.due)} />
      <div className="flex items-center gap-2 pt-1 text-[11px] text-white/55">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${t.pct}%`, background: "var(--c)" }} /></span>
        <span className="num">{t.pct}%</span>
      </div>
      {t.description && <p className="line-clamp-6 pt-1 text-[12px] leading-relaxed text-white/75">{t.description}</p>}
      <div className="pt-2"><Out href={t.url}>Open {child ? "subtask" : "task"} in Zoho Projects</Out></div>
      {!child && <Hint>Click the card to branch to its subtasks.</Hint>}
    </div>
  );
}

/* ---------- the map ---------- */
export default function BranchView({ tree, demo, header }: { tree: BranchTree; demo: boolean; header?: React.ReactNode }) {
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
  // The map takes the rest of the screen below it (with a small margin)
  const [fill, setFill] = useState<number | null>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const w = wrap.current;
      if (!w) return;
      const top = w.getBoundingClientRect().top + window.scrollY;
      setFill(Math.max(480, window.innerHeight - top - 24));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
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
    <div>
      {/* one thin bar: back, title, legend, actions */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {header}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2" aria-label="Legend">
            {([["root", "Contract"], ["order", "Service order"], ["ob", "Obligation"], ["task", "Parent task"], ["child", "Subtask"]] as [Kind, string][]).map(([k, l]) => (
              <li key={k} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px]" style={{ background: COLOR[k] }} />{l}</li>
            ))}
          </ul>
          <span
            className="hidden text-ink-3 sm:inline-flex"
            title={`Hover a card for its details and links; click it to grow the next branch. Obligations are a read-only copy from Zoho Contracts. The contract maps to its project by Contract ID, and each obligation to the task tagged with it (older untagged tasks by name)${demo ? "; subtasks shown are sample data in demo mode" : "; subtasks are read live from Zoho Projects"}.`}
            aria-label="About this map"
          >
            <Icon name="help" size={14} />
          </span>
          <div className="flex gap-1.5">
            <button type="button" className="btn !min-h-[30px] !py-1 text-[13px]" onClick={openAll}><Icon name="layers" size={13} />Branch all</button>
            <button type="button" className="btn !min-h-[30px] !py-1 text-[13px]" onClick={foldAll}><Icon name="minus" size={13} />Fold all</button>
          </div>
        </div>
      </div>

      <div ref={wrap} className="bmap" style={fill ? { height: fill } : undefined} role="region" aria-label={`Contract map for ${tree.client}`}>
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
                <span className="flex h-full w-full flex-col gap-2 text-left">
                  <span className="text-[12px] font-semibold text-white/85">Master service agreement</span>
                  <span className="bpaper">
                    <span className="h-1.5 w-full bg-[#7cc4f0]" />
                    <span className="flex items-center justify-between px-2 pt-1.5">
                      <img src="/logo-mark.png" alt="" className="h-3.5 w-auto opacity-80" />
                      <span className="rotate-[-6deg] rounded-[3px] border border-[#245fae] px-1 text-[6.5px] font-bold uppercase tracking-wide text-[#245fae]">{root.status === "DRAFT COMPLETED" ? "Draft ready" : root.status}</span>
                    </span>
                    <span className="px-2 pt-1.5 text-[9px] font-bold leading-tight text-[#1f2430] line-clamp-3">{root.title}</span>
                    <span className="px-2 pt-0.5 text-[6.5px] text-[#6b7280]">{root.type} · {root.createdOn}</span>
                    <span className="mt-1.5 space-y-[3px] px-2">{[92, 100, 84, 96, 70, 88, 60, 90].map((x, i) => <span key={i} className="block h-[2px] rounded bg-[#e3e6ec]" style={{ width: `${x}%` }} />)}</span>
                    <span className="mt-auto flex justify-between border-t border-[#eef0f3] px-2 py-1 text-[6.5px] text-[#6b7280]"><span>{root.obligations.length} obligations</span><span className="font-mono">…{root.id.slice(-5)}</span></span>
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
                      <span className="text-[13px] font-semibold text-white">{c.type === "Service Order" ? `Service order #${k + 1}` : c.type}</span>
                      <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-white/60">{c.title}</span>
                      <span className="mt-auto flex items-center gap-2 text-[11px] text-white/55">{c.amount && <span className="num">{c.amount}</span>}<span>{c.obligations.length} obligation{c.obligations.length === 1 ? "" : "s"}</span></span>
                    </span>
                  }
                  details={<ContractDetails c={c} kind="order" />}
                />
              </div>
            );
          })}

          {/* obligations, parent tasks, subtasks */}
          {rows.map((r, i) => {
            if (!r.o) return <div key={`empty-${i}`} style={{ gridColumn: 3, gridRow: i + 1 }} className="text-[12px] text-white/40">No obligations on this contract yet.</div>;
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
                        <span className="line-clamp-2 text-[13px] font-medium leading-snug text-white/95">{o.title}</span>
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
                            <span className="line-clamp-1 text-[13px] font-medium text-white/95">{o.task.name}</span>
                            <span className="mt-0.5 flex items-center gap-2 text-[11px] text-white/55">{o.task.key && <span className="font-mono">{o.task.key}</span>}<span>{o.task.status}</span></span>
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
                        face={<span className="text-left text-[12px] text-white/55">No task linked yet</span>}
                        details={
                          <div className="px-4 pb-4 pt-3 text-[12px] leading-relaxed text-white/70">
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
                      <Node hot={hot === `child:${o.id}:msg`} onHot={onHot} id={`child:${o.id}:msg`} kind="child" title="Couldn't load subtasks" register={register} delay={200} dashed label="Couldn't load subtasks from Zoho" face={<span className="text-[12px] text-white/60">Couldn&apos;t load subtasks</span>} details={<div className="px-4 pb-4 pt-3 text-[12px] text-white/70">{st.message} <button type="button" className="ml-1 underline" onClick={() => void loadSubs(o.task!.id)}>Try again</button></div>} />
                    ) : !st.items.length ? (
                      <Node hot={hot === `child:${o.id}:msg`} onHot={onHot} id={`child:${o.id}:msg`} kind="child" title="No subtasks" register={register} delay={200} dashed label="This task has no subtasks in Zoho" face={<span className="text-[12px] text-white/55">No subtasks in Zoho</span>} details={<div className="px-4 pb-4 pt-3 text-[12px] text-white/70">This task has no subtasks in Zoho Projects.</div>} />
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
                              <span className="line-clamp-1 text-[13px] font-medium text-white/95">{c.name}</span>
                              <span className="mt-0.5 flex items-center gap-2 text-[11px] text-white/55"><span className={`bdot is-${c.closed ? "ok" : /progress/i.test(c.status) ? "go" : "idle"}`} aria-hidden />{c.status}{c.due && <span className="num">· {fmt(c.due)}</span>}</span>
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
            {(Object.keys(COLOR) as Kind[]).map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L8,4 L0,8 z" fill={COLOR[k]} />
              </marker>
            ))}
          </defs>
          {paths.map((p) => (
            <g key={p.id} style={{ ["--c" as string]: COLOR[p.kind] }}>
              <path d={p.d} className="bglow" pathLength={1} style={{ animationDelay: `${Math.max(0, p.delay)}ms` }} />
              <path d={p.d} className="bline" pathLength={1} style={{ animationDelay: `${Math.max(0, p.delay)}ms` }} />
              <path d={p.d} className="bhead" markerEnd={`url(#arrow-${p.kind})`} style={{ animationDelay: `${Math.max(0, p.delay) + 520}ms` }} />
            </g>
          ))}
        </svg>
        <div className="pointer-events-none absolute left-0 top-0" style={{ width: box.w, height: box.h }} aria-hidden>
          {paths.filter((p) => fresh.has(p.id)).map((p) => (
            <span key={`pulse-${p.id}`} className="bpulse" style={{ offsetPath: `path("${p.d}")`, ["--c" as string]: COLOR[p.kind] }} />
          ))}
        </div>
      </div>
    </div>
  );
}
