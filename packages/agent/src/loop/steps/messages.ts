import type {
  AgentOrigin,
  AgentRequest,
  AssistantIdentity,
  ChatLine,
  ChatMessage,
  ConversationPlace,
  Person,
  RecentTurn,
  ToolCall,
  ToolResult,
} from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { BRIEF_CHARS, cut } from '@eara/runtime';
import type { CitableItem } from '../../tools/citable.ts';
import type { ToolOutput } from '../../tools/definition.ts';
import { clarifyTool } from '../../tools/run/finish.ts';
import { day, minutesBefore } from '../../utils/dates.ts';
import { FLAG } from '../guardrails/input.ts';

// Builds what the model reads. Anything written by a person or returned by a tool goes in as
// JSON inside tags, so it can't be mistaken for an instruction.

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

interface FirstMessage {
  assistant: AssistantIdentity;
  asker: Person;
  now: Date;
  asOf: Date | undefined;
  where: Where;
  recentMessages: readonly ChatLine[];
  earlierTurns: readonly RecentTurn[];
  channelRef: string | null;
  message: string;
}

/** Everything the model knows at the start: who is asking, where, and what they said. */
export function firstMessage(input: FirstMessage): string {
  const { now } = input;
  const recent = input.recentMessages.map(({ speaker, text, at }) => ({
    speaker,
    text,
    minutesAgo: minutesBefore(now, at),
  }));

  // Put the oldest first, like in the chat.
  const turns = [...input.earlierTurns].reverse().map((turn) => ({
    question: turn.question,
    answer: turn.answer,
    channel: turn.origin,
    sameChat: turn.channelRef !== null && turn.channelRef === input.channelRef,
    minutesAgo: minutesBefore(now, turn.at),
  }));

  return [
    // The owner chose this. It sets who the agent speaks as, and never changes its rules.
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

/** Items the model may cite, each with its ref. */
type Shown = readonly { ref: string; receipt: CitableItem; flagged?: boolean }[];

const TOO_MANY = 'More than fit: ask for less at a time (a narrower search or a shorter span).';

/** A tool's result, as text for the model. */
export function toolOutputText(output: ToolOutput, shown: Shown, omitted = 0): string {
  const items = itemsFor(shown, (text) => text);
  const more = omitted === 0 ? {} : { omitted, note: TOO_MANY };
  return JSON.stringify({ items, ...more, ...output.data });
}

/** A shorter version for when space is tight. It keeps the refs and the first words. */
export function briefText(shown: Shown, data: ToolOutput['data']): string {
  const items = itemsFor(shown, (text) => cut(text, BRIEF_CHARS));
  return JSON.stringify({ items, shortened: true, ...data });
}

const itemsFor = (shown: Shown, textOf: (text: string) => string) =>
  shown.map(({ ref, receipt, flagged }) => ({
    ref,
    type: receipt.type,
    text: textOf(receipt.text),
    ...(flagged === true ? { flag: FLAG } : {}),
  }));

/** Tells the model what went wrong. */
export const errorText = (error: { code: string; message: string }): string =>
  JSON.stringify({ error });

/** The asker's words, when they answer something Eara asked. */
export const askerReply = (reply: string): ChatMessage => ({
  role: 'user',
  content: asData('reply_from_asker', reply),
});

/** Adds the asker's answer to the question the model just asked. */
export const answerToQuestion = (
  messages: readonly ChatMessage[],
  reply: string,
): ChatMessage[] => [
  resultsOfLastStep(messages, (call) =>
    call.name === clarifyTool.name
      ? { output: JSON.stringify({ asked: true }), isError: false }
      : null,
  ),
  askerReply(reply),
];

const NOT_RUN = {
  output: errorText({ code: 'not_run', message: 'The step finished; this call was not run.' }),
  isError: true,
};

/**
 * Gives every call of the last step a result, because the model provider rejects a call
 * without one. Calls that `resultFor` returns null for are marked as not run.
 */
export function resultsOfLastStep(
  messages: readonly ChatMessage[],
  resultFor: (call: ToolCall) => Pick<ToolResult, 'output' | 'isError'> | null,
): ChatMessage {
  const last = messages.at(-1);
  const calls = last?.role === 'assistant' ? last.toolCalls : [];
  return {
    role: 'tool',
    results: calls.map((call) => ({
      callId: call.id,
      name: call.name,
      ...(resultFor(call) ?? NOT_RUN),
    })),
  };
}
