import assert from "node:assert/strict";
import type { AuditWireEntry } from "./audit-read.js";
import { currentDomainScopeKey, discordOwnedAsks, fenceRowRoutineId, isSessionGrantRow, platformOwnedAsks, ownRoutineFenceRows, routineIdsCreatedIn, splitFenceRows } from "./grant-fence-rows.js";
import { isLeftoverConnectorWriteRoutine } from "./routine-connector-fixture.js";

const SESSION = "wrun_session_this_run";
const OTHER = "wrun_session_other_room";
const DOMAIN = "oe-grant-domain::e2e-unified";

const row = (action: string, detail: Record<string, unknown>): AuditWireEntry => ({
  ts: "2026-01-27T10:30:43.000Z",
  org: "default",
  platform: "discord",
  workspace: "e2e",
  action,
  detail,
});

const refusedHere = row("grant.refused", { gate: "grant_already_live", scopeKey: SESSION, domainScopeKey: DOMAIN });
const askedHere = row("grant.asked", { connector: "notion", scopeKey: SESSION, domainScopeKey: DOMAIN });
const refusedOther = row("grant.refused", { gate: "grant_already_live", scopeKey: OTHER, domainScopeKey: DOMAIN });
const askedOther = row("grant.asked", { connector: "notion", scopeKey: OTHER, domainScopeKey: DOMAIN });
const wrongAction = row("grant.granted", { scopeKey: SESSION, domainScopeKey: DOMAIN });
const noScope = row("grant.refused", { gate: "grant_already_live" });

assert.equal(isSessionGrantRow(refusedHere, SESSION), true);
assert.equal(isSessionGrantRow(askedHere, SESSION), true);
assert.equal(isSessionGrantRow(refusedOther, SESSION), false);
assert.equal(isSessionGrantRow(askedOther, SESSION), false);
assert.equal(isSessionGrantRow(wrongAction, SESSION), false);
assert.equal(isSessionGrantRow(noScope, SESSION), false);
assert.equal(isSessionGrantRow(row("grant.refused", { scopeKey: "" }), ""), false);

const lateWindow = [refusedOther, refusedHere];
assert.equal(lateWindow.some((e) => isSessionGrantRow(e, SESSION)), true);
assert.equal(currentDomainScopeKey(lateWindow, SESSION), DOMAIN);
const earlyWindow = [refusedOther];
assert.equal(earlyWindow.some((e) => isSessionGrantRow(e, SESSION)), false);
assert.equal(currentDomainScopeKey(earlyWindow, SESSION), undefined);

console.log("grant-fence-rows-test: isSessionGrantRow — 11 assertions passed");

// OPE-2863: ship #268. Attempt 1 of S-ROUTINE-CONNECTOR-WRITE was killed before teardown, so its undeclared arm-A
// routine fired inside attempt 2's arm-B window. Its refusal must not count against arm B's absence gate.
{
  const OP = "notion__notion-create-pages";
  const fence = (action: string, routine: string | null, reason?: string) =>
    row(action, { op: OP, tier: "write", grant: `connector.tool:${OP}`, routine, ...(reason === undefined ? {} : { reason }) });
  const ownLift = fence("connector.unattended_lift", "oe-routine:rt_armb:g1");
  const orphanRefusal = fence("connector.refused", "oe-routine:rt_orphan_a:g1", "ask-unattended");
  const ownRefusal = fence("connector.refused", "oe-routine:rt_armb:g1", "ask-unattended");
  const jobRefusal = fence("connector.refused", null, "ask-unattended");
  const otherFamily = row("connector.refused", { op: OP, reason: "audience_floor" });
  const created = row("routine.create", { id: "rt_armb", trigger: "once" });
  const granted = row("routine.permission_granted", { routine: "rt_armb", key: "oe-routine:rt_armb:g1" });

  assert.equal(fenceRowRoutineId(ownLift), "rt_armb");
  assert.equal(fenceRowRoutineId(jobRefusal), undefined);
  assert.equal(fenceRowRoutineId(row("connector.refused", { routine: "rt_armb" })), undefined, "a bare id is not a permission key");

  const ids = routineIdsCreatedIn([created, granted, orphanRefusal]);
  assert.deepEqual([...ids], ["rt_armb"]);
  assert.equal(routineIdsCreatedIn([orphanRefusal, ownLift]).size, 0, "fence rows never name a routine as created");

  const window = [ownLift, orphanRefusal, jobRefusal, otherFamily, created];
  const naive = splitFenceRows(window, OP);
  assert.equal(naive.refused.length, 2, "NEGATIVE CONTROL: without attribution, the orphan's and the job's refusals count against arm B");
  const { own, foreign } = ownRoutineFenceRows(window, OP, ids);
  const attributed = splitFenceRows(own, OP);
  assert.equal(attributed.refused.length, 0, "arm B's absence gate counts only arm B's own routine");
  assert.equal(attributed.lifted.length, 1);
  assert.equal(attributed.otherRefusals.length, 1, "a non-fence refusal family passes through unchanged");
  assert.deepEqual(foreign, [orphanRefusal, jobRefusal]);
  assert.equal(splitFenceRows(ownRoutineFenceRows([ownRefusal, ownLift], OP, ids).own, OP).refused.length, 1, "arm B's OWN refusal still counts, so the gate is not vacuous");
  assert.equal(ownRoutineFenceRows([ownLift], OP, new Set()).own.length, 0, "with no own routine id, nothing is attributed");

  const leftover = { status: "active", nextRunAt: "2026-11-22T04:00:00.000Z", prompt: "Delegate this … titled 'OE e2e rcwa-4123' whose one-line body contains the exact token rcwa-4123." } as const;
  assert.equal(isLeftoverConnectorWriteRoutine(leftover), true);
  assert.equal(isLeftoverConnectorWriteRoutine({ ...leftover, prompt: "post a daily summary of the channel" }), false, "a routine without the leg's tokens is not touched");
  assert.equal(isLeftoverConnectorWriteRoutine({ ...leftover, status: "disabled" }), false, "a routine that is not active is not touched");
  assert.equal(isLeftoverConnectorWriteRoutine({ ...leftover, prompt: "token xrcwa-4123x" }), false);
  console.log("grant-fence-rows-test: own-routine attribution — 17 assertions passed");
}

{
  // OPE-2878 — S-GRANT-TAP-slack picks its ask by the OWNER's platform, the head of the owner principal key.
  const slackAsk = row("grant.asked", { connector: "notion", owner: "slack/T1/U1", scopeKey: SESSION });
  const discordAsk = row("grant.asked", { connector: "notion", owner: "discord/1234", scopeKey: SESSION });
  const bareOwner = row("grant.asked", { connector: "notion", owner: "slack", scopeKey: SESSION });
  const slackGrant = row("grant.granted", { owner: "slack/T1/U1", scopeKey: SESSION });
  const rows = [slackAsk, discordAsk, bareOwner, slackGrant];
  assert.deepEqual(platformOwnedAsks(rows, "slack"), [slackAsk], "only a grant.asked row whose owner key starts with the platform counts");
  assert.deepEqual(platformOwnedAsks(rows, "discord"), [discordAsk]);
  assert.deepEqual(discordOwnedAsks(rows), platformOwnedAsks(rows, "discord"), "the Discord filter is the platform filter");
  assert.deepEqual(platformOwnedAsks(rows, "teams"), [], "a platform with no ask yields nothing");
  console.log("grant-fence-rows-test: platform-owned asks — 4 assertions passed");
}