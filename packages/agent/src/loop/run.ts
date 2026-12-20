import type {
  AgentLog,
  AgentReply,
  AgentRequest,
  AssistantIdentity,
  CalendarReader,
  ChatModel,
  Clock,
  Ids,
  Person,
  RunFinish,
  SavedRun,
  Telemetry,
} from '@eara/core';
import { DEFAULT_ASSISTANT, isEaraError } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { LIMITS, type Limits } from '../limits.ts';
import type { Tool, ToolContext } from '../tools/definition.ts';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import type { CheckedReply } from './answer/citations.ts';
import { createLedger } from './answer/ledger.ts';
import { outcomeOf } from './answer/outcome.ts';
import { replyFor } from './answer/reply.ts';
import { assessCompletion, needsRepair, repairMessage } from './evaluate/completion.ts';
import { goalFrom } from './evaluate/goal.ts';
import { madeProgress, progressNote, progressOf } from './evaluate/progress.ts';
import { type Finish, isTerminal, type MachineEvent, type MachineState, next } from './machine.ts';
import { errorText, firstMessage, whereOf } from './messages.ts';
import { recordRun } from './record/save.ts';
import { createTrace, recordTransition } from './record/trace.ts';
import { withReply } from './recover/resume.ts';
import { isTryAgain } from './recover/try-again.ts';
import { checkBudget, NOTHING_SPENT } from './state/budget.ts';
import { CHECKPOINT_VERSION, fromCheckpoint, toCheckpoint } from './state/checkpoint.ts';
import { createDeadline, type Deadline } from './state/deadline.ts';
import { NO_PROGRESS_YET, type RunState } from './state/run-state.ts';
import { type CallCache, createCallCache } from './steps/cache.ts';
import { executeCalls } from './steps/calls.ts';
import { type Toolset, takeStep } from './steps/step.ts';

export interface ConversationDeps {
  model: ChatModel;
  clock: Clock;
  tools?: readonly Tool[];
}

export interface AgentDeps extends ConversationDeps {
  reader: MemoryReader;
  /** Members' own calendars; left out when calendars aren't set up. */
  calendar?: CalendarReader;
  log: AgentLog;
  ids: Ids;
  /** Where finished runs are watched from; left out when nothing watches. */
  telemetry?: Telemetry;
  /** The first wait before a read is tried again; tests set 0. */
  retryDelayMs?: number;
}

/** Who the agent is when the request doesn't say: the workspace hasn't hired anyone yet. */
const UNNAMED_ASSISTANT: AssistantIdentity = {
  name: DEFAULT_ASSISTANT.name,
  role: DEFAULT_ASSISTANT.role,
  company: 'the team',
  reportsTo: DEFAULT_ASSISTANT.reportsTo,
  languages: DEFAULT_ASSISTANT.languages,
  personality: DEFAULT_ASSISTANT.personality,
};

/** Earlier turns with the asker, on any channel, are context for this long, this many at most. */
const FOLLOW_UP_WINDOW_MS = 24 * 60 * 60_000;
const FOLLOW_UP_TURNS = 6;

/** The first wait before a read briefly unavailable is tried again. */
const RETRY_DELAY_MS = 250;

/** One request's run, as the driver holds it while it moves the machine. */
interface Run {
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
}

/**
 * One run, as a state machine: `next` decides each move; this performs it (a model step,
 * the calls it made, the reply), traces it and saves where the run got to. Reads run in
 * the asker's scope; every citation is checked against what this run's tools returned.
 * A request sent again under the same key resumes its run, or gets its reply back. An
 * unexpected failure fails the run (its state kept for a retry) and is thrown, never
 * shown to the model.
 */
export async function runAgent(deps: AgentDeps, asked: AgentRequest): Promise<AgentReply> {
  const { scope } = asked;
  const paused = await pausedRun(deps, asked);
  // Nothing saved to go on from: the question it stopped on, asked again (with the
  // asker's reply, when it was a question back to them).
  const request =
    paused !== null && paused.state === null ? { ...asked, question: paused.question } : asked;
  const saved =
    request.requestKey === undefined ? null : await deps.log.findRun(scope, request.requestKey);
  const given = saved === null ? null : savedReply(saved);
  if (given !== null) return given;

  const assistant = request.assistant ?? UNNAMED_ASSISTANT;
  const asker = await deps.reader.member(scope);
  const resumed = paused?.state ?? (saved === null ? null : resumable(saved, deps.clock.now()));
  const state = resumed ?? (await startRun(deps, request, assistant, asker));
  if (resumed !== null) {
    const { machine } = state;
    // A paused run goes on from where it stopped.
    if (machine.phase === 'waiting') state.machine = machine.resumeAt;
    if (paused?.answers === true) withReply(state, asked.question);
    recordTransition(state.trace, {
      from: 'saved',
      to: state.machine.phase,
      reason: paused === null ? 'resumed' : paused.answers ? 'answered' : 'try again',
      at: deps.clock.now(),
    });
  } else if (paused?.answers === true) {
    // It asked already: this run answers with what they said.
    state.clarifications = 1;
    state.messages.push({
      role: 'user',
      content: `<reply_from_asker>${JSON.stringify(asked.question)}</reply_from_asker>`,
    });
  }

  const limits = LIMITS[request.surface];
  const deadline = createDeadline(deps.clock, limits);
  const ctx: ToolContext = {
    scope,
    asker,
    reader: deps.reader,
    now: state.startedAt,
    ...(request.asOf === undefined ? {} : { asOf: request.asOf }),
    resolve: (ref) => state.ledger.get(ref),
    calendar: deps.calendar ?? null,
    signal: deadline.signalFor(false),
  };
  const toolset = toolsetOf(deps, request);
  const saving = request.requestKey !== undefined;
  const cache = createCallCache();
  const run: Run = {
    deps,
    request,
    assistant,
    limits,
    deadline,
    ctx,
    toolset,
    state,
    cache,
    saving,
  };
  let reply: CheckedReply | null = null;
  let finish: Finish | null = null;
  try {
    while (!isTerminal(state.machine)) {
      if (state.machine.phase === 'finish') finish = finishing(state, state.machine.finish);
      const performed = await perform(run);
      if (performed.reply !== undefined) reply = performed.reply;
      await move(run, performed.event);
    }
  } catch (error) {
    await fail(run);
    throw error;
  } finally {
    deadline.dispose();
  }

  const { machine } = state;
  const outcome =
    machine.phase === 'completed' || machine.phase === 'waiting' ? machine.outcome : 'no_reply';
  if (machine.phase === 'waiting') {
    // Kept for the person's reply, whether or not this request could be sent again.
    run.saving = true;
    await save(run);
  }
  await recordRun(deps, recordOf(run), { finish: runFinishOf(finish, reply), outcome }, reply);
  return {
    runId: state.runId,
    latencyMs: deps.clock.now().getTime() - state.startedAt.getTime(),
    noReply: reply === null,
    answer: reply?.answer ?? '',
    abstained: reply?.abstained ?? false,
    citations: reply?.citations ?? [],
    outcome,
  };
}

/** What the current state does, as the event it produced. */
async function perform(run: Run): Promise<{ event: MachineEvent; reply?: CheckedReply | null }> {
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
      const results = await executeCalls(
        deps.clock,
        {
          ...state,
          ctx: run.ctx,
          cache: run.cache,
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
      state.messages.push({ role: 'tool', results });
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
      if (finish.kind === 'escalate' || finish.kind === 'clarify') {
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
const finishing = (state: RunState, finish: Finish): Finish =>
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

/** Moves to the next state, traces the move, and saves where the run is unless it ended. */
async function move(run: Run, event: MachineEvent): Promise<void> {
  const { state } = run;
  const transition = next(state.machine, event);
  traceMove(run, state.machine, transition.state, transition.reason);
  state.machine = transition.state;
  if (!isTerminal(state.machine)) await save(run);
}

/**
 * The run failed: its state is saved as it stood before (with the failure in its trace),
 * so the same request sent again resumes there; then it is logged as failed.
 */
async function fail(run: Run): Promise<void> {
  const { deps, state } = run;
  const resumeAt = state.machine;
  const transition = next(resumeAt, { type: 'crashed' });
  traceMove(run, resumeAt, transition.state, transition.reason);
  await save(run);
  state.machine = transition.state;
  await recordRun(deps, recordOf(run), { finish: 'failed', outcome: null }, null);
}

function traceMove(run: Run, from: MachineState, to: MachineState, reason: string): void {
  const at = run.deps.clock.now();
  recordTransition(run.state.trace, { from: from.phase, to: to.phase, reason, at });
}

async function save(run: Run): Promise<void> {
  if (!run.saving) return;
  const { deps, request, state } = run;
  // What the model wrote after reading a calendar may quote it: none of it is kept, so a
  // retry starts over and reads the calendar again.
  if (state.unkeptCalls.size > 0) {
    run.saving = false;
    await deps.log.dropCheckpoint(request.scope, state.runId);
    return;
  }
  const checkpoint = toCheckpoint(state, deps.clock.now());
  run.saving = await deps.log.saveCheckpoint(request.scope, state.runId, checkpoint);
}

const recordOf = ({ request, state }: Run) => ({
  runId: state.runId,
  started: state.startedAt,
  request,
  trace: state.trace,
  ledger: state.ledger,
});

/** A new run: logged as started, its first message written, at intake. */
async function startRun(
  deps: AgentDeps,
  request: AgentRequest,
  assistant: AssistantIdentity,
  asker: Person,
): Promise<RunState> {
  const { scope } = request;
  const started = deps.clock.now();
  const earlierTurns = await deps.log.recentTurns(scope, {
    since: new Date(started.getTime() - FOLLOW_UP_WINDOW_MS),
    limit: FOLLOW_UP_TURNS,
  });
  const runId = deps.ids.uuid();
  await deps.log.startRun(scope, {
    id: runId,
    surface: request.surface,
    origin: request.origin,
    channelRef: request.channelRef,
    question: request.question,
    model: deps.model.version,
    createdAt: started,
    requestKey: request.requestKey ?? null,
  });
  return {
    runId,
    startedAt: started,
    machine: { phase: 'intake' },
    messages: [
      {
        role: 'user',
        content: firstMessage({
          assistant,
          asker,
          now: started,
          asOf: request.asOf,
          where: whereOf(request),
          recentMessages: request.recentMessages ?? [],
          earlierTurns,
          channelRef: request.channelRef,
          message: request.question,
        }),
      },
    ],
    ledger: createLedger(),
    trace: createTrace(),
    spent: { ...NOTHING_SPENT },
    unkeptCalls: new Set(),
    goal: null,
    progress: { ...NO_PROGRESS_YET, tried: [] },
    repairs: 0,
    clarifications: 0,
    fallback: null,
  };
}

/** Paused runs are picked up within this long. */
const PAUSED_FOR_MS = 24 * 60 * 60_000;

/**
 * The asker's paused run in this conversation that this message goes on with: any
 * message answers the question it asked; after it stopped, only "try again". With its
 * state, when it can be read, or only the question it stopped on.
 */
async function pausedRun(
  deps: AgentDeps,
  request: AgentRequest,
): Promise<{ state: RunState | null; question: string; answers: boolean } | null> {
  if (request.channelRef === null) return null;
  const now = deps.clock.now();
  const since = new Date(now.getTime() - PAUSED_FOR_MS);
  const paused = await deps.log.findPaused(request.scope, request.channelRef, since);
  if (paused === null) return null;
  // The same words again are the question sent once more (a retried job), not its answer.
  const answers = paused.outcome === 'needs_clarification' && request.question !== paused.question;
  if (!answers && (paused.outcome !== 'escalated' || !isTryAgain(request.question))) return null;
  return { state: resumable(paused, now), question: paused.question, answers };
}

/** A run that already completed: its reply, when it was saved. A calendar answer never is. */
function savedReply(saved: SavedRun): AgentReply | null {
  if (saved.status !== 'completed' || saved.outcome === null) return null;
  if (saved.answer === null && saved.outcome !== 'no_reply') return null;
  return {
    runId: saved.id,
    latencyMs: 0,
    noReply: saved.outcome === 'no_reply',
    answer: saved.answer ?? '',
    abstained: saved.outcome === 'insufficient_evidence' || saved.outcome === 'budget_exhausted',
    citations: saved.citations,
    outcome: saved.outcome,
  };
}

/** A run left running, failed or paused, whose saved state is still good: where it carries on. */
function resumable(saved: SavedRun, now: Date): RunState | null {
  const { checkpoint } = saved;
  const { status } = saved;
  if (status !== 'running' && status !== 'failed' && status !== 'waiting_for_input') return null;
  if (checkpoint === null || checkpoint.version !== CHECKPOINT_VERSION) return null;
  if (checkpoint.expiresAt <= now) return null;
  return fromCheckpoint(saved.id, checkpoint.state);
}

function toolsetOf(deps: AgentDeps, request: AgentRequest): Toolset {
  const tools = toolsetFor(
    request.surface,
    // Private: nobody but the asker will see the answer.
    {
      allowNoReply: request.allowNoReply,
      private: request.scope.listenerIds === undefined,
      askBack: request.repliesElsewhere !== true,
    },
    deps.tools ?? TOOLS,
  );
  return {
    tools,
    byName: new Map(tools.map((tool) => [tool.name, tool])),
    finishing: tools.filter((tool) => tool.effect === 'terminal').map((tool) => tool.name),
    actions: new Set(tools.filter((tool) => tool.effect === 'action').map((tool) => tool.name)),
  };
}

/** How the run finished, as telemetry counts it: an answer that found nothing is an abstention. */
function runFinishOf(finish: Finish | null, reply: CheckedReply | null): RunFinish {
  if (finish === null) return 'failed';
  return finish.kind === 'answer' && reply?.abstained === true ? 'abstain' : finish.kind;
}
