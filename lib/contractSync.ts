// Read-only copy of Zoho Contracts: contracts, their Contract ID, Service Order → master, obligations.
// Only GET requests; nothing is ever written to Zoho Contracts. Runs after the Projects sync, at most
// every 30 minutes. If the Zoho connection lacks contracts.contracts.READ, it records why and stops;
// the Clients page then keeps using the saved snapshot.
import type { Prisma } from "@prisma/client";
import { prisma, getState, setState } from "./db";
import { cget, listFrom } from "./zoho/client";
import type { Obligation } from "./contracts";

export type StoredObligation = Obligation & {
  apiName: string;
  statusCode: number | null;
  instanceNo: number | null; // the current month's instance (recurring)
};

const EVERY = 30 * 60_000;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PRIORITY: Record<string, string> = { "0": "Low", "1": "Medium", "2": "High" };
const CONTRACT_STATUS: Record<string, string> = { "1": "ACTIVE", "3": "TERMINATION INITIATED", "7": "ON HOLD", "9": "TERMINATED", "10": "EXPIRED", "12": "DRAFT" };

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const person = (v: any): string | null => str(v?.displayName ?? v?.name ?? v?.emailId ?? (typeof v === "string" ? v : null));

/** Zoho dates arrive as millis, ISO or "dd-MMM-yyyy"; the UI shows "dd-MMM-yyyy". */
export function toDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" || /^\d{10,13}$/.test(String(v))) { const n = Number(v); return new Date(n < 1e12 ? n * 1000 : n); }
  const s = String(v);
  const m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ,]*(\d{4})/);
  if (m) { const d = new Date(`${m[2]} ${m[1]} ${m[3]} UTC`); return isNaN(+d) ? null : d; }
  const d = new Date(s);
  return isNaN(+d) ? null : d;
}
export const showDate = (d: Date | null) => (d ? `${String(d.getUTCDate()).padStart(2, "0")}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}` : null);

/** The detail response wraps the contract under `contracts` or `contract`, as a list or a map. */
export function unwrapContract(json: any): any {
  const v = json?.contracts ?? json?.contract ?? json;
  return Array.isArray(v) ? v[0] ?? null : v;
}

export function normaliseObligation(o: any): StoredObligation | null {
  const statusCode = o?.status === undefined || o?.status === null ? null : Number(o.status);
  if (statusCode === 0) return null; // removed
  const instances: any[] = Array.isArray(o?.instances) ? o.instances : [];
  const recurring = Boolean(o?.recurring && Object.keys(o.recurring).length);
  const current = instances.find((i) => i?.isCurrent) ?? null;
  const pick = current ?? [...instances].sort((a, b) => (Number(b?.sequenceNumber) || 0) - (Number(a?.sequenceNumber) || 0))[0] ?? null;
  const due = toDate(pick?.dueOn);
  const allDone = instances.length > 0 && instances.every((i) => Number(i?.status) === 14);
  const status =
    statusCode === 14 || (!recurring && allDone) ? "COMPLETED"
    : statusCode === 13 ? "PAUSED"
    : !instances.length ? "Scheduled"
    : recurring ? "IN PROGRESS"
    : "NOT STARTED";
  return {
    apiName: String(o?.apiName ?? o?.name ?? ""),
    title: String(o?.name ?? o?.title ?? "Obligation"),
    desc: String(o?.description ?? ""),
    category: str(o?.category?.displayName ?? o?.category?.name) ?? "Delivery",
    owner: person(o?.taskOwners?.[0]) ?? person(o?.owner) ?? "",
    priority: PRIORITY[String(o?.priority)] ?? str(o?.priority) ?? "",
    recurrence: recurring ? "Recurring" : "One-Time",
    due: showDate(due),
    status,
    overdueTask: instances.some((i) => i?.isOverDue && Number(i?.status) !== 14),
    dueNo: recurring && pick?.sequenceNumber ? `DUE #${pick.sequenceNumber}` : null,
    statusCode,
    instanceNo: recurring && current?.sequenceNumber ? Number(current.sequenceNumber) : null,
  };
}

export function normaliseContract(listItem: any, detail: any) {
  const d = detail ?? {};
  const l = listItem ?? {};
  const type = d.contractType ?? l.contractType ?? {};
  const sys = str(d.systemStatus ?? l.systemStatus);
  const stage = (d.amendments ?? l.amendments ?? []).find?.((a: any) => a?.isCurrent)?.stage;
  const amount = str(d.amount ?? l.amount);
  const currency = str(d.currency?.code ?? d.currency ?? l.currency);
  const created = toDate(d.addedTime ?? d.createdTime ?? l.addedTime ?? l.createdTime ?? (d.amendments ?? l.amendments ?? [])[0]?.startDate);
  return {
    apiName: String(d.apiName ?? l.apiName),
    contractId: str(d.contractId ?? l.contractId),
    name: String(d.name ?? l.name ?? d.apiName ?? l.apiName),
    typeApi: str(type.apiName ?? (typeof type === "string" ? type : null)),
    typeName: str(type.name ?? type.displayName),
    status: (sys && CONTRACT_STATUS[sys]) || (typeof stage === "string" ? stage.toUpperCase() : null) || (d.isActive ? "ACTIVE" : "DRAFT"),
    counterparty: str(d.counterParty?.name ?? l.counterParty?.name ?? d.counterParty ?? l.counterParty),
    ownerName: person(d.owner ?? l.owner),
    ownerEmail: str(d.owner?.emailId ?? l.owner?.emailId),
    createdOn: created,
    endsOn: toDate(l.endson ?? d.endson ?? d.endDate),
    amount: amount ? `${currency ? `${currency} ` : ""}${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : null,
    masterApiName: str(d.masterContract?.apiName),
    masterContractId: str(d.masterContract?.contractId),
    modifiedAt: str(d.modifiedTime ?? l.modifiedTime),
  };
}

/** Pull contracts from Zoho Contracts into the dashboard (read-only). Returns a one-line summary. */
export async function syncContracts({ force = false } = {}): Promise<string> {
  const last = Number(await getState("contracts.last_try")) || 0;
  if (!force && Date.now() - last < EVERY) return "contracts: up to date";
  await setState("contracts.last_try", String(Date.now()));
  try {
    const list: any[] = listFrom(await cget("allcontracts"), "contracts").filter((c) => c?.apiName);
    const stored = new Map((await prisma.contract.findMany()).map((c) => [c.apiName, c]));
    let fetched = 0;
    for (const item of list) {
      const prev = stored.get(item.apiName);
      // The list has no Contract ID: read the detail when the contract is new or has changed
      const fresh = !prev || !prev.contractId || (item.modifiedTime && String(item.modifiedTime) !== prev.modifiedAt);
      const detail = fresh ? unwrapContract(await cget(`contracts/${encodeURIComponent(item.apiName)}`)) : null;
      if (fresh) fetched++;
      const obligations = listFrom(await cget(`contracts/${encodeURIComponent(item.apiName)}/obligations`), "Obligation")
        .map(normaliseObligation)
        .filter(Boolean) as StoredObligation[];
      const n = normaliseContract(item, detail);
      const data = {
        ...(detail
          ? n
          : { name: n.name, status: prev?.status ?? n.status, counterparty: n.counterparty ?? prev?.counterparty, endsOn: n.endsOn ?? prev?.endsOn, modifiedAt: n.modifiedAt }),
        obligations: obligations as unknown as Prisma.InputJsonValue,
        removedAt: null,
      };
      await prisma.contract.upsert({ where: { apiName: item.apiName }, create: { ...n, obligations: data.obligations }, update: data });
    }
    if (list.length) {
      await prisma.contract.updateMany({ where: { apiName: { notIn: list.map((c) => c.apiName) }, removedAt: null }, data: { removedAt: new Date() } });
    }
    await setState("contracts.last_ok", new Date().toISOString());
    await setState("contracts.last_error", "");
    return `${list.length} contracts (${fetched} read in full)`;
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const why = /OAUTH_SCOPE_MISMATCH|scope|401|INVALID_OAUTHTOKEN/i.test(msg)
      ? "The Zoho connection can't read Zoho Contracts yet. Reconnect Zoho in Settings to add read access to contracts."
      : msg.slice(0, 200);
    await setState("contracts.last_error", why);
    return `contracts not read: ${why.slice(0, 90)}`;
  }
}
