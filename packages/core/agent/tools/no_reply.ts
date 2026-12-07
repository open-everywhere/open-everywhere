import { defineTool } from "eve/tools";
import { never } from "eve/tools/approval";
import { z } from "zod";
import { markNoReplyThisTurn, peekNoReplyThisTurn, type NoReplyReason } from "../channels/no-reply-signal.js";
import { END_TURN_WITH_SENTINEL_INSTRUCTION, NO_REPLY_SENTINEL } from "../channels/normalized-wake.js";
import {
  markWakeDeclinedThisTurn,
  standDownAckOwedThisTurn,
  standDownAckOwedMessage,
  NO_REPLY_AFTER_STAND_DOWN_ACTION,
  postedThisTurn,
} from "../channels/reply-signal.js";
import {
  SETTLEMENT_REPORT_SKIPPED_ACTION,
  pendingDelegationsParentedTo,
  refuseSettlementReport,
  settlementReportOwedMessage,
} from "../access/pending-delegation-signal.js";
import { OE_WORK_RESULT_ATTR, rememberWorkDeclined, workDeclined, workRequestIdOfLedger } from "../channels/work.js";
import { dmAnchorSurfaceForToken, isDmSeatToken } from "../channels/window-key.js";
import { getOperationalStore } from "../operational/provider.js";
import {
  conversationEnrolledForSilence,
  NO_REPLY_ADDRESSED_TO_OTHER_REFUSAL,
  NO_REPLY_ON_ENGAGED_ACTION,
  ENGAGED_QUESTION_REFUSED_REASONS,
  NO_REPLY_ON_ENGAGED_QUESTION_ACTION,
  noReplyEngagedQuestionRefusal,
} from "../channels/engaged-wake.js";
import { engagedQuestionThisTurn } from "../channels/engaged-question-signal.js";
import { resolvePartition } from "../memory/partition.js";
import { bindFrom } from "../identity/binding.js";
import { standDownAckRoute } from "./stand_down.js";
import { noteTurnCloseoutRefusal } from "../model/turn-closeout.js";
import { auditToolAction } from "../audit/tool-action.js";
import { auditSilencesEnabled } from "../audit/audit.js";
import { currentTurnAddressed, currentTurnId, currentWakeId, currentWindowToken, deploymentOrg, type BindableContext } from "../identity/binding.js";
import { carriesNonRequesterStamp } from "../identity/non-requester.js";
import { readWindowRing } from "../channels/session-tail-record.js";
import { answeredRepeatOnRing } from "../channels/session-tail.js";

export const NO_REPLY_REASONS = [
  "addressed_to_other",
  "reacted_instead",
  "nothing_to_add",
  "not_relevant",
  "duplicate",
  "user_requested_silence",
  "awaiting_context",
  "other",
] as const;

export const NO_REPLY_REDUNDANT_CLOSEOUT_REASON = "no-reply-redundant";

// The reasons that mean the room needs nothing from this wake. A `work` job forwarded from the same
// wake in the same turn is then recorded as declined, so its result does not tell the seat that
// people are waiting (J-NOT, OPE-2872). Other reasons leave the job's relay unchanged.
export const NO_REPLY_DECLINES_WORK: ReadonlySet<string> = new Set(["nothing_to_add", "not_relevant", "addressed_to_other"]);

export type WorkDeclineInput = {
  readonly turnId: string | undefined;
  readonly wakeId: string | undefined;
  readonly reason: string;
  // Any post this turn may have promised the result or answered someone, so it blocks a decline.
  readonly postedThisTurn: boolean;
  // Every message in a DM is to the agent, so a DM job is always asked for.
  readonly dmSeat: boolean;
  // A person's own message that addressed the agent is an ask. A wrong silence on it must not also
  // silence the job's result, or the person who asked gets no reply at all (J2 on ship #270). An
  // internal dispatch (a work result, a seat wake, a task brief, a redrive) is never a person's address.
  // See `addressedByPerson` for what the guard reads.
  readonly addressed: boolean;
  // On a work-result turn, the request whose result this turn answers. A follow-up job forwarded
  // here is declined only when that request was itself declined.
  readonly resultRequest: string | undefined;
};

type WorkDeclineDeps = {
  readonly remember: typeof rememberWorkDeclined;
  readonly declined: typeof workDeclined;
  readonly store: () => Parameters<typeof rememberWorkDeclined>[0];
  readonly org: () => string;
};

const WORK_DECLINE_DEPS: WorkDeclineDeps = { remember: rememberWorkDeclined, declined: workDeclined, store: getOperationalStore, org: deploymentOrg };

// Records as declined each job this turn forwarded from `wakeId` itself. Four guards keep the relay:
// a post in this turn, a DM seat, a person's message that addressed the agent, and a result turn
// whose own job was asked for. A promise made in a later turn cannot undo a decline. Only the unasked note's
// wording lets the seat act on one.
export async function declineWorkForwardedOnWake(input: WorkDeclineInput, deps: WorkDeclineDeps = WORK_DECLINE_DEPS): Promise<readonly string[]> {
  if (!NO_REPLY_DECLINES_WORK.has(input.reason)) return [];
  if (input.wakeId === undefined || input.wakeId.length === 0) return [];
  if (input.postedThisTurn || input.dmSeat || input.addressed) return [];
  const requestIds = pendingDelegationsParentedTo(input.turnId, input.wakeId)
    .map((task) => workRequestIdOfLedger(task))
    .filter((id): id is string => id !== undefined);
  if (requestIds.length === 0) return [];
  const store = deps.store();
  const org = deps.org();
  if (input.resultRequest !== undefined && !(await deps.declined(store, org, input.resultRequest))) return [];
  const atIso = new Date().toISOString();
  for (const id of requestIds) await deps.remember(store, org, id, atIso).catch(() => undefined);
  return requestIds;
}

function dmSeatTurn(ctx: BindableContext): boolean {
  const continuation = (ctx as { channel?: { continuationToken?: unknown } }).channel?.continuationToken;
  // Any window anchored to a DM counts: the anchor seat and the thread, task and work windows under it.
  return [continuation, currentWindowToken(ctx)].some((token) => dmAnchorSurfaceForToken(token) !== undefined || isDmSeatToken(token));
}

// A turn counts as a person's address only when it is addressed and carries no non-requester stamp.
// That stamp marks the internal dispatches that arrive as `direct-mention` (a work result, a task
// brief, a seat wake, a redrive). It also marks a person's email that quotes earlier mail, so that
// email keeps the old rule. A work-request wake has no stamp, but its session forwards no `work` job.
function addressedByPerson(ctx: BindableContext): boolean {
  const attrs = (ctx as { session?: { auth?: { current?: { attributes?: Record<string, unknown> } } } }).session?.auth?.current?.attributes;
  return !carriesNonRequesterStamp(attrs) && currentTurnAddressed(ctx);
}

function workResultRequestOf(ctx: BindableContext): string | undefined {
  const v = (ctx as { session?: { auth?: { current?: { attributes?: Record<string, unknown> } } } }).session?.auth?.current?.attributes?.[OE_WORK_RESULT_ATTR];
  const first = Array.isArray(v) ? v[0] : v;
  return typeof first === "string" && first.length > 0 ? first : undefined;
}

export const NO_REPLY_DUPLICATE_UNANSWERED_ACTION = "reply.no_reply_duplicate_refused";

export const NO_REPLY_DUPLICATE_UNANSWERED_REFUSAL =
  "This message addressed you, and you have not answered it in this conversation — " +
  "`duplicate` is not available on this wake. An older copy of the same words in the history above " +
  "does not answer a new ask: the person is asking again now, and on a message that addressed you " +
  "another participant's answer does not discharge yours either. Answer it, or do what it asks.";

export const NO_REPLY_NOTE =
  `Turn reply requirement satisfied — silence recorded as this turn's answer. ` +
  `${END_TURN_WITH_SENTINEL_INSTRUCTION} Do not call another tool.`;

export default defineTool({
  endsTurn: true,
  description:
    "End this turn without posting a reply. Call it, then stop — text after it is discarded. " +
    "`addressed_to_other` — multi-party thread, message is for someone else; " +
    "`reacted_instead` — an UNADDRESSED message acknowledged with an emoji react; never use it on " +
    "a message that addressed you, which is owed one short reply as well as the react; " +
    "`nothing_to_add` — would just be agreeing/restating, no new information; " +
    "`not_relevant` — auto-respond/firehose message doesn't warrant a response; " +
    "`duplicate` — the room already has the ANSWER: an earlier reply of yours, or another " +
    "participant, answered this. A question asked again that nobody answered is not covered; answer it; " +
    "`user_requested_silence` — user asked you to stop / stay quiet; " +
    "`awaiting_context` — passively observing the thread, will weigh in once humans add more; " +
    "`other` — none of the above (say why in `explanation`).",
  inputSchema: z
    .object({
      reason: z.enum(NO_REPLY_REASONS).describe("Why you're not replying — see the tool description for what each value means."),
      explanation: z
        .string()
        .min(10)
        .max(500)
        .optional()
        .describe('Required when reason is "other": why none of the named reasons fit.'),
    })
    .superRefine((v, ctx) => {
      if (v.reason === "other" && (v.explanation === undefined || v.explanation.trim().length < 10)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["explanation"],
          message: 'reason "other" requires an explanation — one sentence on why none of the named reasons fit.',
        });
      }
    }),
  outputSchema: z.object({ acknowledged: z.boolean(), reason: z.string(), note: z.string() }),
  approval: never(),
  async execute(input, ctx) {
    const confabulated =
      /\breply\b[^.]{0,60}?\b(unavailable|not available|isn'?t available|can'?t|cannot)\b/i;
    const confabulatedInverted = /\b(can'?t|cannot|unable to|no way to)\b[^.]{0,30}?\breply\b/i;
    if (input.explanation && (confabulated.test(input.explanation) || confabulatedInverted.test(input.explanation))) {
      throw new Error(
        "Don't conclude from silence that `reply` is gone — if you believe it can't deliver, " +
          "call it and read the error; otherwise pick a named reason for silence.",
      );
    }
    const turnIdForGuards = currentTurnId(ctx as BindableContext);
    if (standDownAckOwedThisTurn(turnIdForGuards)) {
      await auditToolAction(ctx, NO_REPLY_AFTER_STAND_DOWN_ACTION, {
        reason: input.reason,
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      });
      throw new Error(standDownAckOwedMessage(standDownAckRoute()));
    }
    const owedReport = refuseSettlementReport(turnIdForGuards);
    if (owedReport !== undefined) {
      await auditToolAction(ctx, SETTLEMENT_REPORT_SKIPPED_ACTION, {
        task: owedReport,
        reason: input.reason,
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      });
      throw new Error(settlementReportOwedMessage());
    }
    if (input.reason === "addressed_to_other" && peekNoReplyThisTurn() === null) {
      let enrolled = false;
      let anchor: string | undefined;
      try {
        const binding = bindFrom(ctx as BindableContext);
        anchor = binding.engagementKey ?? binding.threadTs;
        enrolled = await conversationEnrolledForSilence(resolvePartition(ctx as BindableContext), anchor);
      } catch {
        enrolled = false;
      }
      if (enrolled) {
        await auditToolAction(ctx, NO_REPLY_ON_ENGAGED_ACTION, {
          reason: input.reason,
          ...(anchor ? { anchor } : {}),
          ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        });
        throw new Error(NO_REPLY_ADDRESSED_TO_OTHER_REFUSAL);
      }
    }
    if (
      ENGAGED_QUESTION_REFUSED_REASONS.has(input.reason) &&
      peekNoReplyThisTurn() === null &&
      engagedQuestionThisTurn(turnIdForGuards) &&
      !postedThisTurn(turnIdForGuards)
    ) {
      await auditToolAction(ctx, NO_REPLY_ON_ENGAGED_QUESTION_ACTION, {
        reason: input.reason,
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      });
      throw new Error(noReplyEngagedQuestionRefusal(input.reason));
    }
    if (input.reason === "duplicate" && peekNoReplyThisTurn() === null && currentTurnAddressed(ctx as BindableContext)) {
      const window = await readWindowRing();
      if (window === undefined || !answeredRepeatOnRing(window.ring, window.container)) {
        await auditToolAction(ctx, NO_REPLY_DUPLICATE_UNANSWERED_ACTION, {
          reason: input.reason,
          window: window === undefined ? "unread" : "no-answered-copy",
          ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        });
        throw new Error(NO_REPLY_DUPLICATE_UNANSWERED_REFUSAL);
      }
    }
    const already = peekNoReplyThisTurn();
    if (already !== null) {
      await noteTurnCloseoutRefusal(ctx as BindableContext, NO_REPLY_REDUNDANT_CLOSEOUT_REASON);
      if (auditSilencesEnabled()) {
        await auditToolAction(ctx, "reply.no_reply_redundant", {
          reason: input.reason,
          already,
          ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        });
      }
      return {
        acknowledged: true,
        reason: input.reason,
        note: `Silence already recorded this turn; no second no_reply logged. ${END_TURN_WITH_SENTINEL_INSTRUCTION}`,
      };
    }
    markNoReplyThisTurn(input.reason as NoReplyReason);
    const wakeId = currentWakeId(ctx as BindableContext);
    markWakeDeclinedThisTurn(currentTurnId(ctx as BindableContext), wakeId);
    const turnIdForDecline = currentTurnId(ctx as BindableContext);
    await declineWorkForwardedOnWake({
      turnId: turnIdForDecline,
      wakeId,
      reason: input.reason,
      postedThisTurn: postedThisTurn(turnIdForDecline),
      dmSeat: dmSeatTurn(ctx as BindableContext),
      addressed: addressedByPerson(ctx as BindableContext),
      resultRequest: workResultRequestOf(ctx as BindableContext),
    }).catch(() => []);
    await auditToolAction(ctx, "reply.no_reply_observed", {
      reason: input.reason,
      ...(wakeId ? { wakeId } : {}),
    });
    if (auditSilencesEnabled()) {
      await auditToolAction(ctx, "reply.no_reply", {
        reason: input.reason,
        ...(wakeId ? { wakeId } : {}),
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      });
    }
    return {
      acknowledged: true,
      reason: input.reason,
      note: NO_REPLY_NOTE,
    };
  },
});
