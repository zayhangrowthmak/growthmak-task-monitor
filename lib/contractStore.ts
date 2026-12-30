import { notRemoved } from "./zoho/sync";
// Contracts for the Clients page and contract maps, mapped to Zoho projects the same way the Zoho Flow
// does it (see the mapping handover):
//   1. the project whose Contract ID field holds the contract's Contract ID
//   2. else the project whose Contract Link points at the contract
//   3. else, for a Service Order, the project of its master Service Agreement
//   4. else (legacy, older projects only) a project named after the counterparty
// Contracts come from the read-only copy of Zoho Contracts; until that has run once, from the snapshot.
import { prisma, getState } from "./db";
import { clientOf } from "./clients";
import { apiNameFromLink } from "./zoho/contractFields";
import { CONTRACTS, CONTRACTS_SNAPSHOT_DATE, type Contract } from "./contracts";
import type { StoredObligation } from "./contractSync";

export type MatchedBy = "contract-id" | "link" | "master" | "client-agreement" | "name";
export type MappedContract = Contract & {
  contractKey: string | null; // numeric Contract ID
  typeApi: string | null;
  masterApiName: string | null;
  masterContractId: string | null;
  projectIds: string[];
  clientName: string | null;
  matchedBy: MatchedBy | null;
  isOrder: boolean;
};
export type ProjectRef = { id: string; name: string; client: string; contractId: string | null; contractLink: string | null };

const squash = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
export const isServiceOrder = (c: { typeApi?: string | null; type?: string }) => /order-form|service order/i.test(`${c.typeApi ?? ""} ${c.type ?? ""}`);

/** Which projects a contract belongs to, and how that was decided (pure, for tests). */
export function mapContract(
  c: { slug: string; contractKey: string | null; counterparty: string; masterApiName: string | null; masterContractId: string | null; isOrder?: boolean },
  projects: ProjectRef[],
  all: { slug: string; contractKey: string | null; counterparty?: string; isOrder?: boolean; masterApiName?: string | null; masterContractId?: string | null }[]
): { projectIds: string[]; matchedBy: MatchedBy | null } {
  const byId = (id: string | null) => (id ? projects.filter((p) => p.contractId === id) : []);
  const byLink = (api: string | null) => (api ? projects.filter((p) => apiNameFromLink(p.contractLink) === api) : []);
  let hit = byId(c.contractKey);
  if (hit.length) return { projectIds: hit.map((p) => p.id), matchedBy: "contract-id" };
  hit = byLink(c.slug);
  if (hit.length) return { projectIds: hit.map((p) => p.id), matchedBy: "link" };
  if (c.masterApiName || c.masterContractId) {
    const masterKey = c.masterContractId ?? all.find((x) => x.slug === c.masterApiName)?.contractKey ?? null;
    hit = [...byId(masterKey), ...byLink(c.masterApiName)];
    if (hit.length) return { projectIds: [...new Set(hit.map((p) => p.id))], matchedBy: "master" };
  }
  // A Service Order whose Master Contract isn't set in Zoho Contracts: it belongs under the client's
  // Service Agreement when exactly one agreement has the same counterparty (as the Request Contract
  // pop-up matches them). Read-only stand-in until the master is set in Zoho.
  if (c.isOrder && !c.masterApiName && !c.masterContractId) {
    const cpo = squash(c.counterparty);
    const agreements = cpo.length >= 3 ? all.filter((x) => !x.isOrder && squash(x.counterparty) === cpo) : [];
    if (agreements.length === 1) {
      const a = agreements[0];
      const m = mapContract({ slug: a.slug, contractKey: a.contractKey, counterparty: a.counterparty ?? "", masterApiName: null, masterContractId: null }, projects, all);
      if (m.projectIds.length) return { projectIds: m.projectIds, matchedBy: "client-agreement" };
    }
  }
  // Legacy: only for projects that don't carry a Contract ID yet
  const cp = squash(c.counterparty);
  if (cp.length >= 3) {
    hit = projects.filter((p) => !p.contractId && (squash(p.name) === cp || squash(p.name).endsWith(cp) || squash(p.client) === cp));
    if (hit.length) return { projectIds: hit.map((p) => p.id), matchedBy: "name" };
  }
  return { projectIds: [], matchedBy: null };
}

async function projectRefs(): Promise<ProjectRef[]> {
  const rows = await prisma.project.findMany({ where: notRemoved });
  return rows.map((p) => ({ id: p.id, name: p.name, client: clientOf({ clientFromTag: null }, p).name, contractId: p.contractId, contractLink: p.contractLink }));
}

function fromStore(rows: Awaited<ReturnType<typeof prisma.contract.findMany>>): (Contract & { contractKey: string | null; typeApi: string | null; masterApiName: string | null; masterContractId: string | null })[] {
  return rows.map((r) => ({
    slug: r.apiName,
    id: r.contractId ?? r.apiName,
    contractKey: r.contractId,
    title: r.name,
    status: r.status,
    type: r.typeName ?? (isServiceOrder(r) ? "Service Order" : "Service Agreement"),
    typeApi: r.typeApi,
    counterparty: r.counterparty ?? "",
    owner: r.ownerName ?? "",
    createdOn: r.createdOn ? r.createdOn.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "",
    amount: r.amount ?? undefined,
    match: /$^/, // unused for live contracts: mapping is by Contract ID
    masterApiName: r.masterApiName,
    masterContractId: r.masterContractId,
    obligations: (r.obligations as unknown as StoredObligation[]) ?? [],
  }));
}

export type ContractBook = {
  contracts: MappedContract[];
  source: "zoho" | "snapshot";
  asOf: string; // when the copy was taken
  error: string | null; // why Zoho Contracts couldn't be read, if it couldn't
};

/** All contracts, each mapped to its projects and client. */
export async function contractBook(): Promise<ContractBook> {
  const [rows, projects, lastOk, error] = await Promise.all([
    prisma.contract.findMany({ where: { removedAt: null }, orderBy: { createdOn: "desc" } }),
    projectRefs(),
    getState("contracts.last_ok"),
    getState("contracts.last_error"),
  ]);
  const live = rows.length > 0;
  const base = live
    ? fromStore(rows)
    : CONTRACTS.map((c) => ({ ...c, contractKey: c.id, typeApi: null, masterApiName: null, masterContractId: null }));
  const clientById = new Map(projects.map((p) => [p.id, p.client]));
  const withKind = base.map((c) => ({ ...c, isOrder: isServiceOrder(c) }));
  const contracts: MappedContract[] = base.map((c) => {
    let { projectIds, matchedBy } = mapContract({ ...c, isOrder: isServiceOrder(c) }, projects, withKind);
    // Snapshot only: its hand-written client match, when the projects carry no Contract ID yet
    if (!live && !projectIds.length) {
      const hit = projects.filter((p) => c.match.test(p.client) || c.match.test(p.name));
      if (hit.length) [projectIds, matchedBy] = [hit.map((p) => p.id), "name"];
    }
    const clients = [...new Set(projectIds.map((id) => clientById.get(id)).filter(Boolean))] as string[];
    return { ...c, projectIds, matchedBy, clientName: clients[0] ?? null, isOrder: isServiceOrder(c) };
  });
  return {
    contracts,
    source: live ? "zoho" : "snapshot",
    asOf: live ? new Date(lastOk ?? Math.max(...rows.map((r) => +r.syncedAt))).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : CONTRACTS_SNAPSHOT_DATE,
    error: error || null,
  };
}

/** A client's contracts: Service Agreements first, then their Service Orders. */
export const contractsOfClient = (book: ContractBook, client: string) =>
  book.contracts.filter((c) => c.clientName === client).sort((a, b) => Number(a.isOrder) - Number(b.isOrder));
export const unlinkedContracts = (book: ContractBook) => book.contracts.filter((c) => !c.clientName);
