import type { AgentRequest, AssistantIdentity, Person } from '@eara/core';
import { DEFAULT_ASSISTANT } from '@eara/core';
import { TOOLS, toolsetFor } from '../tools/registry.ts';
import { createLedger } from './answer/ledger.ts';
import type { AgentDeps } from './deps.ts';
import { firstMessage, whereOf } from './messages.ts';
import { createTrace } from './record/trace.ts';
import { NOTHING_SPENT } from './state/budget.ts';
import { NO_PROGRESS_YET, type RunState } from './state/run-state.ts';
import type { Toolset } from './steps/step.ts';

// A new run: what it starts from, and the tools it's offered.

/** Who the agent is when the request doesn't say: the workspace hasn't hired anyone yet. */
export const UNNAMED_ASSISTANT: AssistantIdentity = {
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

/** A new run: logged as started, its first message written, at intake. */
export async function startRun(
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

export function toolsetOf(deps: AgentDeps, request: AgentRequest): Toolset {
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
