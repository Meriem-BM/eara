import type { CitationSource } from '@eara/core';

export const SORRY = "Sorry, I couldn't pull that up just now. Mind asking again?";

/** Taken in turn: the same line before every slow answer sounds like a machine. */
export const ONE_SEC = [
  'One sec, let me check.',
  'Hmm, let me look.',
  'Let me pull that up.',
] as const;

export const sourceLine = ({ threadTitle, occurredAt }: CitationSource): string =>
  `Source: ${threadTitle ?? 'a meeting'}, ${occurredAt.toISOString().slice(0, 10)}`;
