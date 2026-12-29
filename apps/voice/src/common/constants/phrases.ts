import type { CitationSource } from '@eara/core';

export const SORRY = "Sorry, I couldn't pull that up just now. Mind asking again?";

/** Taken in turn: the same line before every slow answer sounds like a machine. */
export const ONE_SEC = [
  'One sec, let me check.',
  'Hmm, let me look.',
  'Let me pull that up.',
] as const;

/** Posted once in the chat, so an answer without memory doesn't look like a mistake. */
export const MEMORY_OFF = {
  guest:
    "There's someone here I don't know, so I'm not using what I remember, in case it isn't for them.",
  unsure: "I can't be sure who is listening, so I'm not using what I remember in this meeting.",
} as const;

/** Posted in the chat just before Eara leaves. */
export const TIME_IS_UP =
  "Your company has used all its meeting time for today, so I'm leaving now. I'll send the notes from what I heard. I can join meetings again after midnight UTC.";

export const sourceLine = ({ threadTitle, occurredAt }: CitationSource): string =>
  `Source: ${threadTitle ?? 'a meeting'}, ${occurredAt.toISOString().slice(0, 10)}`;
