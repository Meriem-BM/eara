import {
  type CallTranscript,
  DEFAULT_ASSISTANT,
  type GuestCall,
  type KnownPerson,
  nameKey,
  type PastMeeting,
  type Scope,
  type ScopedTx,
} from '@eara/core';
import { speechOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

// Finished calls with someone from outside, to follow up on.

/** How far back we look for a call. */
const RECENT_MEETINGS = 30;

type Deps = Pick<ReadDeps, 'scopedStore'>;

export function callsWithGuests(deps: Deps, scope: Scope): Promise<GuestCall[]> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const meetings = await tx.listPastMeetings(RECENT_MEETINGS);
    const memberOf = await membersAmong(tx, meetings);
    return meetings.flatMap(({ threadId, title, startedAt, speakers }) => {
      const spoke = speakers
        .filter(({ name }) => nameKey(name) !== nameKey(DEFAULT_ASSISTANT.name))
        .map((speaker) => ({ name: speaker.name, member: memberOf(speaker) }));
      const guests = namesOf(spoke.filter(({ member }) => member === undefined));
      if (guests.length === 0) return [];
      const team = namesOf(spoke.filter(({ member }) => member !== undefined));
      const askerSpoke = spoke.some(({ member }) => member?.id === scope.personId);
      return [{ threadId, title, startedAt, guests, team, askerSpoke }];
    });
  });
}

export function callTranscript(
  deps: Deps,
  scope: Scope,
  threadId: string,
): Promise<CallTranscript | null> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const episodes = await tx.listEpisodesOf(threadId);
    const lines = episodes.flatMap(({ content, meta }) =>
      (meta.turns ?? []).map((turn) => {
        const { start, end } = speechOf(turn);
        return { speaker: turn.speaker, text: content.slice(start, end) };
      }),
    );
    return lines.length === 0 ? null : { lines, episodeIds: episodes.map(({ id }) => id) };
  });
}

type Speaker = PastMeeting['speakers'][number];

/** Finds the member each speaker is, or may be. */
async function membersAmong(
  tx: ScopedTx,
  meetings: readonly PastMeeting[],
): Promise<(speaker: Speaker) => KnownPerson | undefined> {
  const ids = meetings.flatMap(({ speakers }) =>
    speakers.flatMap(({ personId }) => personId ?? []),
  );
  const known = await tx.describePeople([...new Set(ids)]);
  const realIds = new Map(known.map(({ id, realId }) => [id, realId]));
  const members = await tx.listMembers();
  return ({ name, personId }) =>
    members.find(({ id }) => personId !== null && id === realIds.get(personId)) ??
    // Meetings show whatever name people typed, so a teammate may look like a stranger.
    members.find((member) => maybeSameName(member.name, name));
}

/** "Lina" and "Lina H." may be Lina Haddad. "Lina Berg" is someone else. */
function maybeSameName(a: string, b: string): boolean {
  const [short = [], long = []] = [a, b]
    .map((name) => nameKey(name).replaceAll('.', '').split(' '))
    .toSorted((one, other) => one.length - other.length);
  return short.every((word, index) => {
    const other = long[index] ?? '';
    return index === 0 ? word === other : word.startsWith(other) || other.startsWith(word);
  });
}

const namesOf = (speakers: readonly { name: string }[]): string[] => [
  ...new Set(speakers.map(({ name }) => name)),
];
