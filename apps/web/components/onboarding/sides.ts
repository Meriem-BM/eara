import type { InterviewStatus, Members } from '@eara/core';
import type { CharacterName } from '@web/components/ui/character.tsx';

// What the left side says at each step: a promise in big letters, and a character with a thought.

export interface Side {
  tone: 'violet' | 'green' | 'amber' | 'blue';
  character: CharacterName;
  thought: string;
  promise: string;
  /** The rest of the promise, in a softer colour. */
  rest: string;
}

const EVERYWHERE = {
  tone: 'violet',
  character: 'memory',
  promise: 'Your team decides things everywhere.',
  rest: 'Eara remembers all of it.',
} as const;

export const startSide: Side = {
  ...EVERYWHERE,
  thought: 'Six questions. Then I’m on your team.',
};

export const welcomeBackSide: Side = { ...EVERYWHERE, thought: 'Good to see you again.' };

export const slackSide: Side = { ...EVERYWHERE, thought: 'See you in Slack.' };

const INTERVIEW = {
  tone: 'violet',
  character: 'memory',
  promise: 'Tell Eara once.',
  rest: 'Your whole team can ask.',
} as const;

/** It thinks about the answer they just gave. */
export function interviewSide({ step, questions }: InterviewStatus, correcting: boolean): Side {
  const left = questions.length - step;
  const last = questions[step - 1];
  if (correcting) return { ...INTERVIEW, thought: 'Changed your mind? No problem.' };
  if (last === undefined) return { ...INTERVIEW, thought: 'I write down every answer.' };
  if (left === 0) return { ...INTERVIEW, thought: 'All written down.' };
  return { ...INTERVIEW, thought: `${last.topic}: got it. ${left} to go.` };
}

export const readySide: Side = {
  tone: 'violet',
  character: 'memory',
  thought: 'That’s a good start!',
  promise: 'Eara knows where to start.',
  rest: 'It learns the rest as you work.',
};

/** It notices who joined last. */
export function teamSide(members: Members): Side {
  const [newest] = members
    .filter(({ you }) => !you)
    .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
  return {
    tone: 'green',
    character: 'follow-ups',
    thought: newest ? `${newest.name} is in. Who’s next?` : 'Who’s joining us?',
    promise: 'One link for your team.',
    rest: 'Private access for everyone.',
  };
}

export const meetingSide: Side = {
  tone: 'amber',
  character: 'meetings',
  thought: 'Save me a seat.',
  promise: 'Invite Eara like anyone else.',
  rest: 'It remembers what was said.',
};

export const joinSide: Side = {
  tone: 'blue',
  character: 'briefing',
  thought: 'Good to have you here.',
  promise: 'Ask about anything you were part of.',
  rest: 'What’s private stays private.',
};
