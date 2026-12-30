import { followUpReply } from './answer/follow-up.ts';
import { outcomeOf } from './answer/outcome.ts';
import { replyFor } from './answer/reply.ts';
import { assessCompletion, needsRepair, repairMessage } from './evaluate/completion.ts';
import type { Finish } from './machine.ts';
import { unansweredIn } from './steps/failure.ts';
import { errorText, resultsOfLastStep } from './steps/messages.ts';
import type { Completion } from './types/goal.ts';
import type { Performed, Run } from './types/run.ts';
import type { PendingChange, RunState } from './types/state.ts';

// How a request ends: with a reply, a question back, or a change to approve.

/** These ways of ending wait for the asker's reply. */
const WAITS: ReadonlySet<Finish['kind']> = new Set(['clarify', 'approve', 'escalate']);

/** Builds the reply. An incomplete answer goes back to the model once. */
export async function finish(run: Run, asked: Finish): Promise<Performed> {
  const { deps, state } = run;
  const { scope } = run.request;
  const final = finishing(state, asked);
  const reply = await replyFor(final, {
    evidence: state.evidence,
    assistant: run.assistant,
    wording: run.ctx.wording,
    cite: (cited) => deps.reader.cite(scope, cited),
    unanswered: unansweredIn(state.trace.steps, run.toolset.actions),
    followUp: (who) => followUpReply(run, who),
  });

  let completion: Completion | null = null;
  if (final.kind === 'answer' && reply !== null) {
    completion = assessCompletion(state.goal, final.input, reply);
    if (needsRepair(completion) && state.repairs === 0) {
      sendBack(state, final, completion);
      return { event: { type: 'needs_repair' } };
    }
  }

  if (final.kind === 'clarify') state.clarifications += 1;
  if (final.kind === 'approve') state.pending = pendingOf(state, final);
  const type = WAITS.has(final.kind) ? 'paused' : 'replied';
  return { event: { type, outcome: outcomeOf(final, reply, completion) }, reply };
}

/** Sends an answer back to the model, saying what is missing. */
function sendBack(
  state: RunState,
  answer: Extract<Finish, { kind: 'answer' }>,
  completion: Completion,
): void {
  state.repairs += 1;
  state.fallback = answer;
  const output = errorText({ code: 'incomplete', message: repairMessage(completion) });
  const results = resultsOfLastStep(state.messages, (call) =>
    call.id === answer.callId ? { output, isError: true } : null,
  );
  state.messages.push(results);
}

/** The proposed change, and the tool that proposed it. */
function pendingOf(state: RunState, proposed: Extract<Finish, { kind: 'approve' }>): PendingChange {
  const tool = state.messages
    .findLast((message) => message.role === 'assistant')
    ?.toolCalls.find((call) => call.id === proposed.callId)?.name;
  return { operationId: proposed.operationId, callId: proposed.callId, tool: tool ?? '' };
}

/**
 * If we sent an answer back to be fixed and then ran out of time or budget, the original
 * answer goes out.
 */
export const finishing = (state: RunState, finish: Finish): Finish =>
  (finish.kind === 'out_of_budget' || finish.kind === 'escalate') && state.fallback !== null
    ? state.fallback
    : finish;
