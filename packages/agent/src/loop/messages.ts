import type {
  AgentOrigin,
  AgentRequest,
  AssistantIdentity,
  ChatLine,
  ConversationPlace,
  Person,
  RecentTurn,
} from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { BRIEF_CHARS, cut } from '@eara/runtime';
import type { CitableItem } from '../tools/citable.ts';
import type { ToolOutput } from '../tools/definition.ts';
import { FLAG } from './checks/incoming.ts';
import { day, minutesBefore } from './utils/time.ts';

// What the model reads. Everything a person wrote or a tool returned goes in as JSON
// inside tags, so no text in it can break the framing or pass for an instruction.

/** Where the conversation is, and how many people will read the reply. */
export interface Where {
  channel: AgentOrigin;
  place: ConversationPlace | null;
  /** Everyone the reply goes to, the asker included. */
  readers: number;
}

export const whereOf = (request: AgentRequest): Where => ({
  channel: request.origin,
  place: request.place ?? null,
  readers: request.scope.listenerIds?.length ?? 1,
});

export function firstMessage(input: {
  assistant: AssistantIdentity;
  asker: Person;
  now: Date;
  asOf: Date | undefined;
  where: Where;
  recentMessages: readonly ChatLine[];
  earlierTurns: readonly RecentTurn[];
  channelRef: string | null;
  message: string;
}): string {
  const { now } = input;
  const recent = input.recentMessages.map(({ speaker, text, at }) => ({
    speaker,
    text,
    minutesAgo: minutesBefore(now, at),
  }));
  // Oldest first, like the chat itself.
  const turns = [...input.earlierTurns].reverse().map((turn) => ({
    question: turn.question,
    answer: turn.answer,
    channel: turn.origin,
    sameChat: turn.channelRef !== null && turn.channelRef === input.channelRef,
    minutesAgo: minutesBefore(now, turn.at),
  }));
  return [
    // Set by the workspace owner: who it speaks as, never what rules it follows.
    asData('assistant_profile', input.assistant),
    '',
    `Asker: ${asJson(input.asker.displayName)}`,
    `Today: ${day(now)}`,
    ...(input.asOf === undefined ? [] : [`As of: ${day(input.asOf)}`]),
    '',
    asData('where', input.where),
    ...(recent.length === 0 ? [] : ['', asData('recent_messages', recent)]),
    ...(turns.length === 0 ? [] : ['', asData('earlier_turns', turns)]),
    '',
    asData('message', input.message),
  ].join('\n');
}

/** A tool's output as the model reads it: citable items with their refs, then any extra data. */
type Shown = readonly { ref: string; receipt: CitableItem; flagged?: boolean }[];

const flagOf = (flagged: boolean | undefined) => (flagged === true ? { flag: FLAG } : {});

/** A tool's result as the model reads it: the items shown, by ref, and its data. */
export function toolOutputText(output: ToolOutput, refs: Shown, omitted = 0): string {
  const items = refs.map(({ ref, receipt, flagged }) => ({
    ref,
    type: receipt.type,
    text: receipt.text,
    ...flagOf(flagged),
  }));
  const more =
    omitted === 0
      ? {}
      : {
          omitted,
          note: 'More than fit: ask for less at a time (a narrower search or a shorter span).',
        };
  return JSON.stringify({ items, ...more, ...output.data });
}

/** The same result shortened, for when the context is tight: refs and first words. */
export function briefText(refs: Shown, data: ToolOutput['data']): string {
  const items = refs.map(({ ref, receipt, flagged }) => ({
    ref,
    type: receipt.type,
    text: cut(receipt.text, BRIEF_CHARS),
    ...flagOf(flagged),
  }));
  return JSON.stringify({ items, shortened: true, ...data });
}

export const errorText = (error: { code: string; message: string }): string =>
  JSON.stringify({ error });
