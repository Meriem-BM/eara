import type { CitationSource } from '@eara/core';

export const SORRY = "Sorry, I couldn't pull that up just now. Mind asking again?";

/** Taken in turn: the same line before every slow answer sounds like a machine. */
export const ONE_SEC = [
  'One sec, let me check.',
  'Hmm, let me look.',
  'Let me pull that up.',
] as const;

/** Said while the work goes on. Taken in turn, like the lines above. */
export const HANDED_OVER = [
  "Let me check. Go on, I'll come back to you.",
  "I'll look into that and get back to you in a moment.",
  'On it. Carry on, this takes me a few seconds.',
] as const;

/** Said once work in the background ended, or has to stop. */
export const AFTERWARDS = {
  okay: 'Okay.',
  dropped: "Okay, I've stopped working on that.",
  busy: "I'm still on the other things you asked. Give me a moment.",
  notHere: "I can't do that while there's someone here I don't know. Ask me in a private chat.",
  noneLeft: "I've used up the questions I can take today, so I can't look into that.",
  failed: "Sorry, that isn't working right now. Please ask me again later.",
  /** After a yes, when nothing says whether it was done. */
  unsure: "I'm not sure that went through. Please check before you ask me again.",
  someoneJoined:
    'Someone new joined, so I dropped what I was working on. Ask me again if you still need it.',
  tooLong: (topic: string) =>
    `I couldn't finish ${topic} in time. Shall I note it for after the meeting?`,
  /** Said when someone joined after a yes: it can't tell them what was in it. */
  doneBefore: (name: string) =>
    `${name}, I've finished with what you answered before someone joined. Ask me about it in a private chat.`,
  workingOn: (topic: string) => `I'm looking into ${topic}.`,
  whoSaidThat: (name: string) => `I heard more than one voice. ${name}, shall I go ahead?`,
  noteThis: (question: string) => `Note this for after the meeting: ${question}`,
} as const;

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
