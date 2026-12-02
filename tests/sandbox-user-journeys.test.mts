import assert from "node:assert/strict";
import test from "node:test";
import {
  journeyProgress,
  journeyStepHref,
  latestStepResults,
  stepForRole,
  userJourneys,
} from "../lib/sandbox-user-journeys.ts";

test("defines the four required role journeys with ordered steps", () => {
  assert.equal(userJourneys.length, 4);
  assert.equal(userJourneys.find((journey) => journey.role === "Nonprofit Organizer")?.steps.length, 8);
  assert.equal(userJourneys.find((journey) => journey.role === "Donor / Bidder")?.steps.length, 9);
  assert.ok(stepForRole("Gather Platform Administrator", "admin-issues"));
});

test("only the latest explicit result determines a step status", () => {
  const latest = latestStepResults([
    { stepId: "one", status: "Failed", testedAt: 100 },
    { stepId: "one", status: "Passed", testedAt: 200 },
  ]);
  assert.equal(latest.get("one")?.status, "Passed");
});

test("a journey is verified only after every required step passes", () => {
  const incomplete = journeyProgress(["one", "two"], [{ stepId: "one", status: "Passed" as const, testedAt: 100 }]);
  assert.deepEqual({ passed: incomplete.passed, untested: incomplete.untested, verified: incomplete.verified }, { passed: 1, untested: 1, verified: false });
  const verified = journeyProgress(["one", "two"], [
    { stepId: "one", status: "Passed" as const, testedAt: 100 },
    { stepId: "two", status: "Passed" as const, testedAt: 100 },
  ]);
  assert.equal(verified.verified, true);
  assert.equal(verified.percent, 100);
});

test("test-page links retain journey context for annotations", () => {
  const href = journeyStepHref("/admin#section", { runId: "run-1", role: "Nonprofit Organizer", stepId: "organizer-manage" });
  assert.match(href, /^\/admin\?/);
  assert.match(href, /journeyRun=run-1/);
  assert.match(href, /journeyStep=organizer-manage/);
  assert.match(href, /#section$/);
});
