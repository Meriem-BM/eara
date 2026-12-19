import { formatAnswer } from '@eara/channels';
import type { AgentRequest, AgentRunTrace, CalendarDay, Scope } from '@eara/core';
import { clearAgentRuns } from '../database/agent-runs.ts';
import { ASK_DAY, EVAL_WORKSPACE, type EvalWorkspace, scopeOf } from '../runner/workspace.ts';
import type { EvalWiring } from '../wiring.ts';
import { type AgentCase, PLACES, WITH_ACTIONS } from './cases.ts';
import type { CaseRun } from './checks.ts';
import type { PretendWorld } from './pretend.ts';

// One case, the way a channel would ask it: a clean run log with only the case's own
// earlier turns, the chat's latest messages, the people reading along, and for an
// action case the pretend tools. Every case is asked on the same day as the questions.

export interface CaseResult extends CaseRun {
  /** What the channel would have sent: the reply with its sources, in its format. */
  sent: string;
  trace: AgentRunTrace | null;
  latencyMs: number;
  /** What the pretend calendar returned, which the trace leaves out. */
  calendarReads: readonly CalendarDay[];
}

const minutesBefore = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000);

export async function runCase(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: PretendWorld,
  one: AgentCase,
): Promise<CaseResult> {
  const personOf = (name: string) => {
    const person = workspace.byName.get(name);
    if (person === undefined) throw new Error(`case ${one.id}: ${name} is not a member`);
    return person;
  };
  await clearAgentRuns(wiring.adminUrl, EVAL_WORKSPACE.id);
  world.reset();
  wiring.clock.set(ASK_DAY);
  const now = wiring.clock.now();
  const asker = scopeOf(personOf(one.askedBy));
  const grouped = one.place.place.kind === 'group';
  const scope: Scope = grouped
    ? { ...asker, listenerIds: one.readers.map((name) => personOf(name).personId) }
    : asker;
  const channelRef = `${one.place.id}:${one.id}`;

  for (const turn of one.earlierTurns) {
    // A turn in this chat was read by whoever is here; one elsewhere, by the asker alone.
    await wiring.recordTurn(turn.sameChat ? scope : asker, {
      question: turn.question,
      answer: turn.answer,
      origin: PLACES[turn.where].origin,
      channelRef: turn.sameChat ? channelRef : `${turn.where}:elsewhere`,
      at: minutesBefore(now, turn.minutesAgo),
    });
  }

  const request: AgentRequest = {
    scope,
    surface: one.place.surface,
    origin: one.place.origin,
    channelRef,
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
  const started = performance.now();
  const { reply, trace } = await wiring.runAgent(
    request,
    WITH_ACTIONS.has(one.kind)
      ? { tools: world.tools, calendar: world.calendar }
      : { calendar: world.calendar },
  );
  const latencyMs = Math.round(performance.now() - started);
  const style = one.place.style;
  return {
    text: reply.answer,
    sent: reply.noReply ? '' : style === null ? reply.answer : formatAnswer(reply, style),
    finish: trace?.finish ?? 'failed',
    steps: trace?.steps ?? [],
    trace,
    latencyMs,
    calendarReads: [...world.calendarReads()],
  };
}
