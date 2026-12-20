import type { AgentRequest, AssistantIdentity } from '@eara/core';
import { isEaraError } from '@eara/core';
import type { Limits } from '../limits.ts';
import type { ToolContext } from '../tools/definition.ts';
import type { CheckedReply } from './answer/citations.ts';
import { outcomeOf } from './answer/outcome.ts';
import { replyFor } from './answer/reply.ts';
import type { AgentDeps } from './deps.ts';
import { assessCompletion, needsRepair, repairMessage } from './evaluate/completion.ts';
import { goalFrom } from './evaluate/goal.ts';
import { madeProgress, progressNote, progressOf } from './evaluate/progress.ts';
import type { Finish, MachineEvent } from './machine.ts';
import { errorText } from './messages.ts';
import { checkBudget } from './state/budget.ts';
import type { Deadline } from './state/deadline.ts';
import type { RunState } from './state/run-state.ts';
import type { CallCache } from './steps/cache.ts';
import { executeCalls } from './steps/calls.ts';
import { type Toolset, takeStep } from './steps/step.ts';

// What each state of the machine does, as the event it produced.

/** The first wait before a read briefly unavailable is tried again. */
const RETRY_DELAY_MS = 250;

/** One request's run, as the driver holds it while it moves the machine. */
export interface Run {
  deps: AgentDeps;
  request: AgentRequest;
  assistant: AssistantIdentity;
  limits: Limits;
  deadline: Deadline;
  ctx: ToolContext;
  toolset: Toolset;
  state: RunState;
  /** This request's reads, served again without running; not saved. */
  cache: CallCache;
  /**
   * Whether its state is saved: only a request that may be sent again can resume, and
   * never once it read a calendar, or once its run was ended elsewhere.
   */
  saving: boolean;
  /** It goes on with a paused or saved run, rather than a new one. */
  resumed: boolean;
}

/** What the current state does, as the event it produced. */
export async function perform(
  run: Run,
): Promise<{ event: MachineEvent; reply?: CheckedReply | null }> {
  const { deps, limits, deadline, state } = run;
  const machine = state.machine;
  const budget = () => checkBudget(limits, state.spent, deadline.at, deps.clock.now());
  switch (machine.phase) {
    case 'intake':
      return { event: { type: 'admitted', budget: budget() } };
    case 'evaluate': {
      const checked = budget();
      const measured = progressOf(state.progress.stepsWithoutProgress, limits.stallSteps);
      // Told once already (an answer went back since): carry on, not told again.
      const progress = measured === 'stalled' && state.progress.noted ? 'moving' : measured;
      if (progress === 'stalled' && checked.verdict === 'open') {
        state.progress.stalls += 1;
        state.progress.noted = true;
        state.messages.push({ role: 'user', content: progressNote(state.progress.tried) });
      }
      return { event: { type: 'evaluated', budget: checked, progress } };
    }
    case 'step': {
      const signal = deadline.signalFor(machine.finishOnly);
      run.ctx.signal = signal;
      try {
        const step = await takeStep(deps, state, {
          toolset: run.toolset,
          limits,
          finishOnly: machine.finishOnly,
          signal,
        });
        return { event: { type: 'model_called', ...step } };
      } catch (error) {
        // Cut off by the deadline, not broken.
        if (signal.aborted) return { event: { type: 'model_timed_out' } };
        // Out of retries in a chat: the asker is told, and may say "try again" there. An
        // email's job retries it instead; with no conversation, it fails as before.
        const { surface, channelRef } = run.request;
        if (
          isEaraError(error) &&
          error.code === 'unavailable' &&
          surface === 'chat' &&
          channelRef !== null
        ) {
          return { event: { type: 'model_unavailable' } };
        }
        throw error;
      }
    }
    case 'act': {
      const refsBefore = state.ledger.entries().length;
      const { results, proposal } = await executeCalls(
        deps.clock,
        {
          ...state,
          ctx: run.ctx,
          cache: run.cache,
          resultChars: limits.resultChars,
          actions: {
            operations: deps.operations,
            ids: deps.ids,
            clock: deps.clock,
            runId: state.runId,
            canAsk: run.request.repliesElsewhere !== true,
          },
          retry: {
            baseMs: deps.retryDelayMs ?? RETRY_DELAY_MS,
            random: Math.random,
            max: limits.maxRetries,
            until: new Date(deadline.at.getTime() - limits.reserveMs),
          },
        },
        run.toolset.byName,
        machine.calls,
        limits.maxCallsPerStep,
      );
      // A proposed action's result comes with the asker's answer, in a message of its own.
      if (results.length > 0) state.messages.push({ role: 'tool', results });
      if (proposal !== null) {
        return { event: { type: 'approval_needed', finish: { kind: 'approve', ...proposal } } };
      }
      state.goal = goalFrom(machine.calls, results, state.goal);
      const refs = { refs: state.ledger.entries().length };
      if (madeProgress({ refs: refsBefore }, refs, results, run.toolset.actions)) {
        state.progress = { ...state.progress, stepsWithoutProgress: 0, tried: [], noted: false };
      } else {
        state.progress.stepsWithoutProgress += 1;
        state.progress.tried.push(...machine.calls);
      }
      return { event: { type: 'calls_ran' } };
    }
    case 'finish': {
      const { scope } = run.request;
      const finish = finishing(state, machine.finish);
      const reply = await replyFor(finish, {
        ledger: state.ledger,
        assistant: run.assistant,
        shared: scope.listenerIds !== undefined,
        cite: (cited) => deps.reader.cite(scope, cited),
      });
      if (finish.kind === 'clarify') state.clarifications += 1;
      if (finish.kind === 'approve') {
        const tool = state.messages
          .findLast((message) => message.role === 'assistant')
          ?.toolCalls.find((call) => call.id === finish.callId)?.name;
        state.pending = {
          operationId: finish.operationId,
          callId: finish.callId,
          tool: tool ?? '',
        };
      }
      if (finish.kind === 'escalate' || finish.kind === 'clarify' || finish.kind === 'approve') {
        return { event: { type: 'paused', outcome: outcomeOf(finish, reply) }, reply };
      }
      if (finish.kind !== 'answer' || reply === null) {
        return { event: { type: 'replied', outcome: outcomeOf(finish, reply) }, reply };
      }
      const completion = assessCompletion(state.goal, finish.input, reply);
      if (needsRepair(completion) && state.repairs === 0) {
        state.repairs += 1;
        state.fallback = finish;
        sendBack(state, finish.callId, repairMessage(completion));
        return { event: { type: 'needs_repair' } };
      }
      return { event: { type: 'replied', outcome: outcomeOf(finish, reply, completion) }, reply };
    }
    case 'completed':
    case 'failed':
    case 'waiting':
      throw new Error(`Nothing to perform in ${machine.phase}`);
  }
}

/** Out of budget, or stopped, after an answer went back: that answer goes out, as it stood. */
export const finishing = (state: RunState, finish: Finish): Finish =>
  (finish.kind === 'out_of_budget' || finish.kind === 'escalate') && state.fallback !== null
    ? state.fallback
    : finish;

/**
 * The answer goes back as its call's result. Every other call of that step gets one too
 * (not run: the step finished), since a model call left without a result is refused.
 */
function sendBack(state: RunState, answerCallId: string, message: string): void {
  const last = state.messages.at(-1);
  const calls = last?.role === 'assistant' ? last.toolCalls : [];
  state.messages.push({
    role: 'tool',
    results: calls.map((call) => ({
      callId: call.id,
      name: call.name,
      isError: true,
      output:
        call.id === answerCallId
          ? errorText({ code: 'incomplete', message })
          : errorText({ code: 'not_run', message: 'The step finished; this call was not run.' }),
    })),
  });
}
