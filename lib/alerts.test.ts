import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerAndReviewers } from "./jobs/alerts";

const u = (id: string, active = true) => ({ id, name: id, email: `${id}@x.com`, cliqEmail: null, active });

test("owner only: the owner gets the alert, no reviewer", () => {
  const r = ownerAndReviewers({ assignees: [{ userId: "a", role: "BOTH", user: u("a") }] });
  assert.deepEqual(r.owners.map((x) => x.id), ["a"]);
  assert.deepEqual(r.reviewers, []);
});

test("sent for review: owner stays responsible, reviewer is told too", () => {
  const r = ownerAndReviewers({ assignees: [{ userId: "a", role: "OWNER", user: u("a") }, { userId: "m", role: "ASSIGNED", user: u("m") }] });
  assert.deepEqual(r.owners.map((x) => x.id), ["a"]);
  assert.deepEqual(r.reviewers.map((x) => x.id), ["m"]);
});

test("no owner recorded: the assignee is treated as owner", () => {
  const r = ownerAndReviewers({ assignees: [{ userId: "b", role: "ASSIGNED", user: u("b") }] });
  assert.deepEqual(r.owners.map((x) => x.id), ["b"]);
  assert.deepEqual(r.reviewers, []);
});

test("inactive people are skipped", () => {
  const r = ownerAndReviewers({ assignees: [{ userId: "a", role: "OWNER", user: u("a", false) }, { userId: "m", role: "ASSIGNED", user: u("m") }] });
  assert.deepEqual(r.owners.map((x) => x.id), ["m"]);
  assert.deepEqual(r.reviewers, []);
});
