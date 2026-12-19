import type {
  AgentOrigin,
  AgentRequest,
  AssistantIdentity,
  ChatLine,
  ConversationPlace,
  Person,
  RecentTurn,
} from '@eara/core';
import type { CitableItem } from '../tools/citable.ts';
import type { ToolOutput } from '../tools/definition.ts';

// What the model reads. Everything a person wrote or a tool returned goes in as JSON
// inside tags, so no text in it can break the framing or pass for an instruction.

const day = (date: Date) => date.toISOString().slice(0, 10);
const minutesBefore = (now: Date, at: Date) =>
  Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));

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
    '<assistant_profile>',
    JSON.stringify(input.assistant),
    '</assistant_profile>',
    '',
    `Asker: ${input.asker.displayName}`,
    `Today: ${day(now)}`,
    ...(input.asOf === undefined ? [] : [`As of: ${day(input.asOf)}`]),
    '',
    '<where>',
    JSON.stringify(input.where),
    '</where>',
    ...(recent.length === 0
      ? []
      : ['', '<recent_messages>', JSON.stringify(recent), '</recent_messages>']),
    ...(turns.length === 0
      ? []
      : ['', '<earlier_turns>', JSON.stringify(turns), '</earlier_turns>']),
    '',
    '<message>',
    JSON.stringify(input.message),
    '</message>',
  ].join('\n');
}

/** A tool's output as the model reads it: citable items with their refs, then any extra data. */
export function toolOutputText(
  output: ToolOutput,
  refs: readonly { ref: string; receipt: CitableItem }[],
): string {
  const items = refs.map(({ ref, receipt }) => ({ ref, type: receipt.type, text: receipt.text }));
  return JSON.stringify({ items, ...output.data });
}

export const errorText = (error: { code: string; message: string }): string =>
  JSON.stringify({ error });
