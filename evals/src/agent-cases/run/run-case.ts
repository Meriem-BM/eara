import { formatAnswer } from '@eara/channels';
import type { AgentRequest, Scope } from '@eara/core';
import { clearAgentRuns } from '../../database/agent-runs.ts';
import { wordsLeftInMemory } from '../../database/leftovers.ts';
import { type EvalWorkspace, scopeIn } from '../../runner/workspace.ts';
import type { EvalWiring } from '../../wiring.ts';
import type { AgentCase } from '../cases/expand.ts';
import { ORIGINS } from '../cases/places.ts';
import type { MockWorld } from '../mocks/world.ts';
import type { CaseResult } from './result.ts';

// One case, the way a channel would ask it: a clean run log with only the case's own
// earlier turns, the chat's latest messages, the people reading along, and for an
// action case the mock tools. Every case is asked on the same day as the questions.

const minutesBefore = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000);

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
  const request: AgentRequest = {
    scope: scopeOf(workspace, one),
    surface: one.place.surface,
    origin: one.place.origin,
    channelRef: chatOf(one),
    question: one.message,
    ...(one.asOf === undefined ? {} : { asOf: new Date(one.asOf) }),
    allowNoReply: one.allowNoReply,
    place: one.place.place,
    recentMessages: one.recentMessages.map((line) => ({
      speaker: line.speaker,
      text: line.text,
      at: minutesBefore(now, line.minutesAgo),
    })),
  };
  const readsBefore = world.calendarReads().length;
  const reachedBefore = world.reached().length;
  const started = performance.now();
  const { reply, trace } = await wiring.runAgent(request, {
    calendar: world.calendar,
    ...(world.web === null ? {} : { web: world.web }),
    ...(world.github === null ? {} : { github: world.github }),
    ...(one.rules.issueTools ? { tools: world.tools } : {}),
    changesMemory: one.rules.changesMemory === true,
    ...(one.rules.managesCompany ? { data: world.company() } : {}),
  });
  const latencyMs = Math.round(performance.now() - started);
  const style = one.place.style;
  const { gone } = one.expect;
  const steps = trace?.steps ?? [];
  return {
    text: reply.answer,
    sent: reply.noReply ? '' : style === null ? reply.answer : formatAnswer(reply, style),
    finish: trace?.finish ?? 'failed',
    // A run that waited for a yes brings its earlier steps along. They were the turn before's.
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

async function recordEarlierTurns(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  one: AgentCase,
): Promise<void> {
  const now = wiring.clock.now();
  for (const turn of one.earlierTurns) {
    // A turn in this chat was read by whoever is here; one elsewhere, by the asker alone.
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

function personIn(workspace: EvalWorkspace, one: AgentCase, name: string) {
  const person = workspace.byName.get(name);
  if (person === undefined) throw new Error(`case ${one.id}: ${name} is not a member`);
  return person;
}

const askerOf = (workspace: EvalWorkspace, one: AgentCase): Scope =>
  scopeIn(workspace.id, personIn(workspace, one, one.askedBy));

function scopeOf(workspace: EvalWorkspace, one: AgentCase): Scope {
  const asker = askerOf(workspace, one);
  if (!isGroup(one)) return asker;
  const listenerIds = one.readers.map((name) => personIn(workspace, one, name).personId);
  return { ...asker, listenerIds };
}
