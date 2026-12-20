import type {
  AgentLog,
  AgentReply,
  AgentRequest,
  AssistantIdentity,
  CalendarBooking,
  CalendarReader,
  ChatModel,
  Clock,
  Ids,
  Person,
  RunFinish,
  SavedRun,
  Telemetry,
} from '@eara/core';
import { type AgentOperations, DEFAULT_ASSISTANT, isEaraError } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { LIMITS, type Limits } from '../limits.ts';
import type { Tool, ToolContext } from '../tools/definition.ts';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import { decisionOf } from './actions/approval-words.ts';
import { answerApproval, answerLate, answerWithoutRun } from './actions/approve.ts';
import type { CheckedReply } from './answer/citations.ts';
import { createLedger } from './answer/ledger.ts';
import { outcomeOf } from './answer/outcome.ts';
import { replyFor } from './answer/reply.ts';
import { checkRequest } from './checks/incoming.ts';
import { checkReply } from './checks/reply.ts';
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
  /** Booking on them; left out when calendars aren't set up. */
  booking?: CalendarBooking;
  log: AgentLog;
  /** What the agent changes outside Eara: each change proposed, decided, run once. */
  operations: AgentOperations;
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
export async function runAgent(deps: AgentDeps, received: AgentRequest): Promise<AgentReply> {
  // Secrets are out of it before anything reads it, saves it or sends it on.
  const { request: asked, ...incoming } = checkRequest(received);
  const { scope } = asked;
  const paused = await pausedRun(deps, asked);
  const settled = await settleApproval(deps, asked, paused);
  if (settled !== null) return settled;
  // Nothing saved to go on from: the question it stopped on, asked again (with the
  // asker's reply, when it was a question or a change put to them).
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
    if (paused?.kind === 'answer') withReply(state, asked.question);
  } else if (paused !== null && paused.kind !== 'try_again') {
    // It asked already: this run answers with what they said.
    if (paused.kind === 'answer') state.clarifications = 1;
    state.messages.push({
      role: 'user',
      content: `<reply_from_asker>${JSON.stringify(asked.question)}</reply_from_asker>`,
    });
  }

  state.checks.removed.push(...incoming.removed);
  state.checks.hidden += incoming.removed.length + incoming.hidden;
  state.checks.flagged += incoming.flagged;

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
    booking: deps.booking ?? null,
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
    if (resumed !== null) {
      // A change it proposed: the asker's answer decides it first.
      if (paused?.kind === 'approval') {
        await answerApproval(
          deps,
          { state, ctx, tools: toolset.byName, resultChars: limits.resultChars },
          asked.question,
        );
      }
      recordTransition(state.trace, {
        from: 'saved',
        to: state.machine.phase,
        reason: paused === null ? 'resumed' : RESUMED_BY[paused.kind],
        at: deps.clock.now(),
      });
    }
    while (!isTerminal(state.machine)) {
      if (state.machine.phase === 'finish') finish = finishing(state, state.machine.finish);
      const performed = await perform(run);
      if (performed.reply !== undefined) {
        reply =
          performed.reply === null
            ? null
            : checkReply(state, performed.reply, {
                shared: scope.listenerIds !== undefined,
                proposal: finish?.kind === 'approve',
                at: deps.clock.now(),
              });
      }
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

const recordOf = ({ request, state, toolset }: Run) => ({
  actions: toolset.actions,
  runId: state.runId,
  started: state.startedAt,
  request,
  trace: state.trace,
  ledger: state.ledger,
  checks: state.checks,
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
    pending: null,
    fallback: null,
    checks: { removed: [], hidden: 0, flagged: 0 },
    calendarReads: [],
  };
}

/** Paused runs are picked up within this long. */
const PAUSED_FOR_MS = 24 * 60 * 60_000;

/**
 * The asker's paused run in this conversation that this message goes on with: any
 * message answers the question it asked; after it stopped, only "try again". With its
 * state, when it can be read, or only the question it stopped on.
 */
async function pausedRun(deps: AgentDeps, request: AgentRequest): Promise<Paused | null> {
  if (request.channelRef === null) return null;
  const now = deps.clock.now();
  const since = new Date(now.getTime() - PAUSED_FOR_MS);
  const paused = await deps.log.findPaused(request.scope, request.channelRef, since);
  if (paused === null) return null;
  // The same words again are the question sent once more (a retried job), not its answer.
  const fresh = request.question !== paused.question;
  const kind: Paused['kind'] | null =
    paused.outcome === 'needs_clarification' && fresh
      ? 'answer'
      : paused.outcome === 'needs_approval' && fresh
        ? 'approval'
        : paused.outcome === 'escalated' && isTryAgain(request.question)
          ? 'try_again'
          : null;
  if (kind === null) return null;
  return { id: paused.id, state: resumable(paused, now), question: paused.question, kind };
}

const RESUMED_BY: Record<Paused['kind'], string> = {
  answer: 'answered',
  approval: 'approval answered',
  try_again: 'try again',
};

/**
 * A yes or no settled in fixed words, without going on with a run: to a paused run that
 * kept nothing or whose change was already decided, or a late one (see `answerLate`).
 * Null when the run goes on as usual.
 */
async function settleApproval(
  deps: AgentDeps,
  request: AgentRequest,
  paused: Paused | null,
): Promise<AgentReply | null> {
  const { channelRef } = request;
  if (paused !== null && paused.kind !== 'approval') return null;
  // Only a plain yes or no can be a late answer: anything else is an ordinary message.
  if (paused === null && (channelRef === null || decisionOf(request.question) === null)) {
    return null;
  }
  const started = deps.clock.now();
  const deadline = createDeadline(deps.clock, LIMITS[request.surface]);
  try {
    const ctx: ToolContext = {
      scope: request.scope,
      asker: await deps.reader.member(request.scope),
      reader: deps.reader,
      now: started,
      resolve: () => undefined,
      calendar: deps.calendar ?? null,
      booking: deps.booking ?? null,
      signal: deadline.signalFor(false),
    };
    const tools = toolsetOf(deps, request).byName;
    const answered =
      paused !== null
        ? await answerWithoutRun(
            deps,
            ctx,
            tools,
            paused.id,
            request.question,
            paused.state === null,
          ).then((settled) => settled && { runId: paused.id, settled })
        : channelRef === null
          ? null
          : await answerLate(deps, ctx, tools, channelRef, request.question);
    if (answered === null) return null;
    return {
      runId: answered.runId,
      latencyMs: deps.clock.now().getTime() - started.getTime(),
      noReply: false,
      answer: answered.settled.answer,
      abstained: false,
      citations: [],
      outcome: answered.settled.outcome,
    };
  } finally {
    deadline.dispose();
  }
}

/** A paused run this message goes on with, and how. */
interface Paused {
  id: string;
  state: RunState | null;
  question: string;
  /** Answers its question; answers the change it proposed; asks it to go on. */
  kind: 'answer' | 'approval' | 'try_again';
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
  const paused = status === 'waiting_for_input' || status === 'waiting_for_approval';
  if (status !== 'running' && status !== 'failed' && !paused) return null;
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
