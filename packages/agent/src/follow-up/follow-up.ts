import { type GuestCall, nameKey } from '@eara/core';
import type { Wording } from '../wording/wording.ts';
import { type Drafted, draftFollowUp } from './draft.ts';
import type { FollowUp, FollowUpDeps, FollowUpRequest } from './types/follow-up.ts';

// The follow-up to one call. The models are given that call's words and nothing else from memory,
// because whoever reads the message was in that call and in no other.

/** The name it has in the log, whether someone asked for it or not. */
export const FOLLOW_UP = 'draft_follow_up';

/** For this long, "shorter" means the last draft. */
const PREVIOUS_FOR_MS = 24 * 60 * 60_000;

/** Null when nothing is left of what was said. */
export async function followUpOn(
  deps: FollowUpDeps,
  { scope, sender, call, askerWords, wording, onCost }: FollowUpRequest,
): Promise<FollowUp | null> {
  const transcript = await deps.reader.callTranscript(scope, call.threadId);
  const [itemId] = transcript?.episodeIds ?? [];
  if (transcript === null || itemId === undefined) return null;

  const since = new Date(deps.clock.now().getTime() - PREVIOUS_FOR_MS);
  const previous =
    askerWords.length === 0
      ? null
      : await deps.log.lastAnswerUsing(scope, { tool: FOLLOW_UP, itemId, since });
  const { title, startedAt, guests, team } = call;
  const finished = { title, startedAt, guests, team, lines: transcript.lines };
  const input = { call: finished, sender, askerWords, previous };
  const drafted = await draftFollowUp(deps.followUps, input, onCost);
  return { text: inWords(drafted, call, wording), episodeIds: transcript.episodeIds };
}

function inWords(drafted: Drafted, { guests, title }: GuestCall, wording: Wording['followUp']) {
  const to = guests.join(', ');
  switch (drafted.kind) {
    case 'draft':
      return wording.draft(to, title, drafted.text);
    case 'none':
      return wording.none(to, title, drafted.why);
    case 'unsure':
      return wording.unsure(to, title, drafted.missing);
  }
}

/** The latest call with that person or with that name in its title, or the latest one of all. */
export function callWith(calls: readonly GuestCall[], who: string | null): GuestCall | undefined {
  const wanted = nameKey(who ?? '')
    .split(' ')
    .filter((word) => word !== '');
  return calls.find(({ guests, title }) => {
    const names = nameKey([...guests, title].join(' '));
    return wanted.every((word) => names.includes(word));
  });
}
