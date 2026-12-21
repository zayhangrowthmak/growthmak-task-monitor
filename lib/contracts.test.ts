import { test } from "node:test";
import assert from "node:assert/strict";
import { contractFieldsOf, apiNameFromLink } from "./zoho/contractFields";
import { mapContract, type ProjectRef } from "./contractStore";
import { normaliseObligation, unwrapContract } from "./contractSync";
import { taggedTasks } from "./branch";

const P = (id: string, name: string, contractId: string | null, contractLink: string | null = null, client = name): ProjectRef => ({ id, name, client, contractId, contractLink });
const LINK = (api: string) => `https://contracts.zoho.in/growthmak#/contract/${api}/summary`;

test("reads the Contract & CRM Link fields in the shapes Zoho returns", () => {
  const v1 = { id_string: "1", custom_fields: [{ label_name: "Contract ID", column_name: "UDF_CHAR5", value: "24697000000206029" }, { label_name: "Contract Start", value: "12-01-2026" }] };
  const f = contractFieldsOf(v1);
  assert.equal(f.contractId, "24697000000206029");
  assert.equal(f.contractStart?.toISOString().slice(0, 10), "2026-12-01"); // MM-dd-yyyy
  assert.equal(contractFieldsOf({ cf_contract_id: "24697000000227204" }).contractId, "24697000000227204");
  assert.equal(contractFieldsOf({ custom_fields: [{ "Contract Link": LINK("abc") }] }).contractLink, LINK("abc"));
  assert.equal(contractFieldsOf({ UDF_CHAR5: "24697000000241004" }).contractId, "24697000000241004");
  assert.equal(contractFieldsOf({ name: "GR-1", custom_fields: [] }).contractId, null);
  assert.equal(apiNameFromLink(LINK("test-growth-client-service-agreement")), "test-growth-client-service-agreement");
});

test("maps a contract to its project in the handover's order", () => {
  const projects = [
    P("gr40", "TSTG - TEST Growth Client", "24697000000227204"),
    P("gr41", "TSTC - Test Counterparty - Zayhan", "24697000000206029"),
    P("old", "Kinetic Motorcycles", null),
    P("lnk", "Linked By Link", null, LINK("by-link-agreement")),
  ];
  const all = [
    { slug: "test-growthmak-service-agreement-workflow-test", contractKey: "24697000000206029" },
    { slug: "test-growth-client-service-agreement", contractKey: "24697000000227204" },
  ];
  const c = (o: Partial<Parameters<typeof mapContract>[0]>) => ({ slug: "x", contractKey: null, counterparty: "Nobody", masterApiName: null, masterContractId: null, ...o });
  assert.deepEqual(mapContract(c({ contractKey: "24697000000227204" }), projects, all), { projectIds: ["gr40"], matchedBy: "contract-id" });
  assert.deepEqual(mapContract(c({ slug: "by-link-agreement" }), projects, all), { projectIds: ["lnk"], matchedBy: "link" });
  // Service Order 2: own Contract ID is on no project; its master's is on GR-41
  assert.deepEqual(
    mapContract(c({ slug: "test-counterparty-zayhan-service-order-2", contractKey: "24697000000244008", masterApiName: "test-growthmak-service-agreement-workflow-test" }), projects, all),
    { projectIds: ["gr41"], matchedBy: "master" }
  );
  assert.deepEqual(mapContract(c({ counterparty: "Kinetic Motorcycles" }), projects, all), { projectIds: ["old"], matchedBy: "name" });
  // a project that already has a Contract ID is never taken over by a name match
  assert.deepEqual(mapContract(c({ counterparty: "TEST Growth Client" }), projects, all), { projectIds: [], matchedBy: null });
  assert.deepEqual(mapContract(c({ counterparty: "Urban Precision" }), projects, all), { projectIds: [], matchedBy: null });
  // A Service Order with no Master Contract set goes under the one Service Agreement of the same counterparty
  const tfsProjects = [P("tfs", "TFS - The Fragrance Secrets", "24697000000221062")];
  const tfsAll = [
    { slug: "the-fragrance-secrets-service-agreement", contractKey: "24697000000221062", counterparty: "Fragrance Secrets Perfumes Trading", isOrder: false },
    { slug: "the-fragrance-secrets-service-order-1", contractKey: "24697000000223471", counterparty: "Fragrance Secrets Perfumes Trading", isOrder: true },
  ];
  assert.deepEqual(
    mapContract(c({ slug: "the-fragrance-secrets-service-order-1", contractKey: "24697000000223471", counterparty: "Fragrance Secrets Perfumes Trading", isOrder: true }), tfsProjects, tfsAll),
    { projectIds: ["tfs"], matchedBy: "client-agreement" }
  );
  // …but never when two agreements share the counterparty (ambiguous)
  const twoAgreements = [...tfsAll, { slug: "tfs-second-agreement", contractKey: "24697000000299999", counterparty: "Fragrance Secrets Perfumes Trading", isOrder: false }];
  assert.deepEqual(
    mapContract(c({ slug: "the-fragrance-secrets-service-order-1", counterparty: "Fragrance Secrets Perfumes Trading", isOrder: true }), tfsProjects, twoAgreements),
    { projectIds: [], matchedBy: null }
  );
});

test("finds an obligation's tasks by the [OBL:…] tag, newest month first", () => {
  const t = (id: string, description: string, isClosed = false) => ({ id, description, isClosed });
  const tasks = [
    t("a", "Contract: X | Obligation: Website | … [OBL:test-growth-client-service-agreement/test-website-launch]"),
    t("b", "RECURRING obligation … month 1. [OBL:test-growth-client-service-agreement/test-monthly-seo-report#1]", true),
    t("c", "RECURRING obligation … month 2. [OBL:test-growth-client-service-agreement/test-monthly-seo-report#2]"),
    t("d", "no tag"),
  ];
  assert.deepEqual(taggedTasks(tasks, "test-growth-client-service-agreement", "test-website-launch").map((x) => x.id), ["a"]);
  assert.deepEqual(taggedTasks(tasks, "test-growth-client-service-agreement", "test-monthly-seo-report").map((x) => x.id), ["c", "b"]);
  assert.deepEqual(taggedTasks(tasks, "other-contract", "test-website-launch"), []);
});

test("normalises obligations and contract details", () => {
  const rec = normaliseObligation({ apiName: "seo", name: "Monthly SEO", status: 1, priority: 2, recurring: { frequency: 1 }, taskOwners: [{ displayName: "Sandeep" }], instances: [{ sequenceNumber: 2, isCurrent: true, dueOn: "2027-01-01", status: 1, isOverDue: false }] })!;
  assert.equal(rec.recurrence, "Recurring");
  assert.equal(rec.dueNo, "DUE #2");
  assert.equal(rec.due, "01-Jan-2027");
  assert.equal(rec.priority, "High");
  assert.equal(rec.owner, "Sandeep");
  assert.equal(normaliseObligation({ apiName: "gone", name: "x", status: 0 }), null);
  assert.equal(normaliseObligation({ apiName: "done", name: "x", status: 1, instances: [{ status: 14 }] })!.status, "COMPLETED");
  assert.equal(unwrapContract({ contracts: [{ apiName: "a" }] }).apiName, "a");
  assert.equal(unwrapContract({ contract: { apiName: "b" } }).apiName, "b");
});
