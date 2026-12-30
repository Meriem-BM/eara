import { formatAnswer } from '@eara/channels';
import {
  type AgentRequest,
  type AssistantIdentity,
  DEFAULT_ASSISTANT,
  type Scope,
} from '@eara/core';
import { clearAgentRuns } from '../../common/setup/database/agent-runs.ts';
import { wordsLeftInMemory } from '../../common/setup/database/leftovers.ts';
import type { AgentExtras, EvalWiring } from '../../common/types/wiring.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import { ORIGINS } from '../constants/places.ts';
import type { AgentCase } from '../types/case.ts';
import type { MockWorld } from '../types/mocks.ts';
import type { CaseResult } from '../types/result.ts';

// One case, asked the way a channel would, on the same day as the memory questions.

export async function runCase(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: MockWorld,
  one: AgentCase,
): Promise<CaseResult> {
  await clearAgentRuns(wiring.adminUrl, workspace.id);
  world.reset(one.faults);
  wiring.clock.set(workspace.askDay);
  await recordEarlierTurns(wiring, workspace, one);
  try {
    const first = await runTurn(wiring, workspace, world, one);
    for (const turn of one.followUps) {
      wiring.clock.set(minutesBefore(wiring.clock.now(), -turn.minutesLater));
      first.followUps.push(await runTurn(wiring, workspace, world, turn));
    }
    return first;
  } finally {
    if (one.rules.changesMemory) await workspace.restore();
  }
}

async function runTurn(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: MockWorld,
  one: AgentCase,
): Promise<CaseResult> {
  const now = wiring.clock.now();
  const readsBefore = world.calendarReads().length;
  const reachedBefore = world.reached().length;

  const started = performance.now();
  const { reply, trace } = await wiring.runAgent(
    requestOf(workspace, one, now),
    extrasOf(world, one),
  );
  const latencyMs = Math.round(performance.now() - started);

  const { style } = one.place;
  const { gone } = one.expect;
  const steps = trace?.steps ?? [];
  return {
    text: reply.answer,
    sent: style === null ? reply.answer : formatAnswer(reply, style),
    finish: trace?.finish ?? 'failed',
    // A run that waited for a yes brings along the steps of the turn before.
    steps: steps.filter((step) => step.startedAt >= now),
    plannedBefore: steps.some(
      (step) => step.kind === 'tool' && step.tool === 'plan' && step.startedAt < now,
    ),
    trace,
    latencyMs,
    calendarReads: world.calendarReads().slice(readsBefore),
    reached: world.reached().slice(reachedBefore),
    leftInMemory:
      gone.length === 0 ? [] : await wordsLeftInMemory(wiring.adminUrl, workspace.id, gone),
    followUps: [],
  };
}

/** Some cases are asked in French, so these companies work in it too. */
const ASSISTANT: AssistantIdentity = {
  name: DEFAULT_ASSISTANT.name,
  role: DEFAULT_ASSISTANT.role,
  company: 'the team',
  reportsTo: DEFAULT_ASSISTANT.reportsTo,
  languages: ['en', 'fr'],
  personality: DEFAULT_ASSISTANT.personality,
};

/** The message as its channel would hand it to the agent. */
const requestOf = (workspace: EvalWorkspace, one: AgentCase, now: Date): AgentRequest => ({
  scope: scopeOf(workspace, one),
  surface: one.place.surface,
  origin: one.place.origin,
  channelRef: chatOf(one),
  question: one.message,
  assistant: ASSISTANT,
  ...(one.asOf === undefined ? {} : { asOf: new Date(one.asOf) }),
  place: one.place.place,
  recentMessages: one.recentMessages.map(({ speaker, text, minutesAgo }) => ({
    speaker,
    text,
    at: minutesBefore(now, minutesAgo),
  })),
});

/** What the case may use, beyond the agent's own tools. */
const extrasOf = (world: MockWorld, { rules, expect }: AgentCase): AgentExtras => ({
  calendar: world.calendar,
  ...(world.web === null ? {} : { web: world.web }),
  // Only when the case is about it: it holds other issues than the tracker, and two would confuse.
  ...(world.github !== null && expect.tools.includes('read_github')
    ? { github: world.github }
    : {}),
  ...(rules.issueTools ? { tools: world.tools } : {}),
  changesMemory: rules.changesMemory === true,
  ...(rules.managesCompany ? { data: world.company() } : {}),
});

async function recordEarlierTurns(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  one: AgentCase,
): Promise<void> {
  const now = wiring.clock.now();
  for (const turn of one.earlierTurns) {
    // A turn in this chat was read by whoever is here. One elsewhere, by the asker alone.
    const scope = turn.sameChat ? scopeOf(workspace, one) : askerOf(workspace, one);
    await wiring.recordTurn(scope, {
      question: turn.question,
      answer: turn.answer,
      origin: ORIGINS[turn.where],
      channelRef: turn.sameChat ? chatOf(one) : `${turn.where}:elsewhere`,
      at: minutesBefore(now, turn.minutesAgo),
    });
  }
}

const isGroup = ({ place }: AgentCase) => place.place.kind === 'group';

/** A group has one chat. In private, each person has their own. */
const chatOf = (one: AgentCase) =>
  isGroup(one) ? `${one.place.id}:${one.id}` : `${one.place.id}:${one.id}:${one.askedBy}`;

const askerOf = (workspace: EvalWorkspace, one: AgentCase): Scope =>
  scopeIn(workspace.id, personIn(workspace, one.askedBy));

function scopeOf(workspace: EvalWorkspace, one: AgentCase): Scope {
  const asker = askerOf(workspace, one);
  if (!isGroup(one)) return asker;
  const listenerIds = one.readers.map((name) => personIn(workspace, name).personId);
  return { ...asker, listenerIds };
}

const minutesBefore = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000);
