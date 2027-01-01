import type { CitationSource } from '@eara/core';
import { DEFAULT_PHRASES, type VoicePhrases } from '@eara/voice';

export const PHRASES: VoicePhrases = {
  ...DEFAULT_PHRASES,
  notHere: "I can't do that until I'm sure who is here. Ask me in a private chat.",
  tooLong: (topic) => `I couldn't finish ${topic} in time. Shall I note it for after the meeting?`,
  doneBefore: (name) =>
    `${name}, I've finished with what you asked for before someone joined. Ask me about it in a private chat.`,
};

export const NONE_LEFT = "I've used up the questions I can take today, so I can't look into that.";

export const workingOn = (topic: string): string => `I'm looking into ${topic}.`;

/** What the agent is asked after a yes to doing it later. */
export const noteThis = (question: string): string =>
  `Note this for after the meeting: ${question}`;

/** Each is posted once in the chat, so an answer without memory doesn't look like a mistake. */
export const MEMORY_OFF = {
  guest:
    "There's someone here I don't know, so I'm not using what I remember, in case it isn't for them.",
  unconfirmed:
    "Until whoever invited me confirms who is here, in our private chat, I only use what's said in this call.",
  unsure: "I can't be sure who is listening, so I'm not using what I remember in this meeting.",
} as const;

/** Posted in the chat just before Eara leaves. */
export const TIME_IS_UP =
  "Your company has used all its meeting time for today, so I'm leaving now. I'll send the notes from what I heard. I can join meetings again after midnight UTC.";

export const sourceLine = ({ threadTitle, occurredAt }: CitationSource): string =>
  `Source: ${threadTitle ?? 'a meeting'}, ${occurredAt.toISOString().slice(0, 10)}`;
