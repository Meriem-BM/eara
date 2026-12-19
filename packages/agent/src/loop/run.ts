import type {
  AgentLog,
  AgentReply,
  AgentRequest,
  AssistantIdentity,
  CalendarReader,
  ChatMessage,
  Ids,
  RunFinish,
  Telemetry,
} from '@eara/core';
import { DEFAULT_ASSISTANT } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { ToolContext } from '../tools/definition.ts';
import { introduction } from '../tools/run/finish.ts';
import { type CheckedReply, checkReply } from './check.ts';
import { type ConversationDeps, converse, type Finish } from './converse.ts';
import { createLedger } from './ledger.ts';
import { recordRun } from './record-run.ts';
import { createTrace } from './trace.ts';
import { firstMessage, whereOf } from './transcript.ts';

export interface AgentDeps extends ConversationDeps {
  reader: MemoryReader;
  /** Members' own calendars; left out when calendars aren't set up. */
  calendar?: CalendarReader;
  log: AgentLog;
  ids: Ids;
  /** Where finished runs are watched from; left out when nothing watches. */
  telemetry?: Telemetry;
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

/**
 * One run: the model picks tools step by step until it answers. Reads run in the
 * asker's scope, several at once; every citation is checked against what this run's
 * tools returned; every step is logged. An unexpected failure fails the run (logged
 * as failed) and is thrown, never shown to the model.
 */
export async function runAgent(deps: AgentDeps, request: AgentRequest): Promise<AgentReply> {
  const { scope } = request;
  const assistant = request.assistant ?? UNNAMED_ASSISTANT;
  const started = deps.clock.now();
  const asker = await deps.reader.member(scope);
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
  });

  const trace = createTrace();
  const ledger = createLedger();
  const ctx: ToolContext = {
    scope,
    asker,
    reader: deps.reader,
    now: started,
    ...(request.asOf === undefined ? {} : { asOf: request.asOf }),
    resolve: (ref) => ledger.get(ref),
    calendar: deps.calendar ?? null,
  };
  const run = { runId, started, request, trace, ledger };
  const replyFor = async (finish: Finish): Promise<CheckedReply | null> => {
    if (finish.kind === 'no_reply') return null;
    if (finish.kind === 'introduce') {
      return { answer: introduction(assistant), abstained: false, citations: [], rejected: 0 };
    }
    if (finish.kind === 'reply') {
      return { answer: finish.text, abstained: false, citations: [], rejected: 0 };
    }
    return checkReply(
      ledger,
      finish.kind === 'answer' ? finish.input : { answer: '', abstained: true, citations: [] },
      (cited) => deps.reader.cite(scope, cited),
      { shared: scope.listenerIds !== undefined },
    );
  };

  let reply: CheckedReply | null;
  let finish: RunFinish;
  try {
    const messages: ChatMessage[] = [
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
    ];
    const finished = await converse(deps, request, { ctx, ledger, trace, messages, started });
    reply = await replyFor(finished);
    finish = finished.kind === 'answer' && reply?.abstained ? 'abstain' : finished.kind;
  } catch (error) {
    await recordRun(deps, run, 'failed', null);
    throw error;
  }

  await recordRun(deps, run, finish, reply);
  return {
    runId,
    latencyMs: deps.clock.now().getTime() - started.getTime(),
    noReply: reply === null,
    answer: reply?.answer ?? '',
    abstained: reply?.abstained ?? false,
    citations: reply?.citations ?? [],
  };
}
