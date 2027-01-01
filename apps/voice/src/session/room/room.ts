import type { MeetingSession } from '@eara/channels';
import type { ChatLine, MeetingRecord, Scope } from '@eara/core';
import { type MemoryReader, planFromWords } from '@eara/memory';
import { ROOM } from '../../common/constants/limits.ts';
import type { MeetingLog } from '../../common/types/log.ts';
import type { ConfirmPeople, Found, Participant } from '../types/room.ts';
import { createConfirmation } from './confirmation.ts';
import { keytermsFor } from './keyterms.ts';
import { createParticipants, peopleHere, roomScope } from './participants.ts';
import { createTopic } from './topic.ts';

// Who is listening, and what Eara may say to all of them. When someone comes, everything kept for
// the room is dropped at once, before we know who they are. Memory opens once whoever brought Eara
// confirms them, because names are only typed. All of it lives in this process only.

interface RoomDeps {
  session: MeetingSession;
  reader: MemoryReader;
  confirm: ConfirmPeople;
  /** Everyone here was confirmed: memory opens once this resolves. */
  onConfirmed(ready: Promise<void>): void;
  onNamesChanged(keyterms: string[]): void;
  log: MeetingLog;
}

export function createRoom(deps: RoomDeps) {
  const { session } = deps;
  const joinerScope: Scope = { workspaceId: session.workspaceId, personId: session.joinerId };
  const participants = createParticipants();
  const topic = createTopic();
  const confirmation = createConfirmation({
    confirm: deps.confirm,
    onConfirmed: () => deps.onConfirmed(reload()),
    onFailed: () => deps.log('could not ask who is here'),
  });

  /** We weren't listening from the start, so there may be people we never heard of. */
  let joinedMidway = false;
  let connectionLost = false;
  /** People heard talking whom Recall never announced. */
  const unannounced = new Set<string>();

  let scope: Scope | null = null;
  /** Why memory is off, when we know who they say they are. */
  let closedFor: 'guest' | 'unconfirmed' | null = null;
  /** Which member each participant is. Empty while we can't tell. */
  let members = new Map<string, string>();
  /** Counts who came in: something said to the room before is not for them. */
  let arrivals = 0;
  let records: readonly MeetingRecord[] = [];
  let lines: ChatLine[] = [];
  /** Nothing said before this is kept: not everyone here heard it. */
  let since = 0;
  let loads = 0;
  /** Finding out who is here, while it lasts. */
  let loading: Promise<void> | null = null;

  const keyterms = () =>
    keytermsFor({
      participants: participants.list().map((person) => person.name),
      title: session.title,
      records: records.map((item) => item.record.content),
    });

  /** Why we can't tell who is listening, or null when we can. */
  function doubt(): string | null {
    if (connectionLost) return 'connection lost';
    if (joinedMidway) return 'joined midway';
    return unannounced.size > 0 ? 'unannounced speaker' : null;
  }

  function startFresh(at: Date) {
    loads += 1;
    arrivals += 1;
    since = at.getTime();
    scope = null;
    members = new Map();
    closedFor = null;
    records = [];
    lines = [];
    topic.forget();
    deps.onNamesChanged(keyterms());
  }

  function reload(): Promise<void> {
    const load = lookUp();
    loading = load;
    const done = () => {
      if (loading === load) loading = null;
    };
    load.then(done, done);
    return load;
  }

  async function lookUp(): Promise<void> {
    if (doubt() !== null || participants.list().length === 0) return;
    loads += 1;
    const load = loads;
    const present = participants.list();
    const matched = await deps.reader.matchParticipants(joinerScope, present);
    if (load !== loads) return;
    const inviterIsHere = matched.includes(session.joinerId);
    // They can't see who is here any more, so their yes wouldn't count.
    if (!inviterIsHere) confirmation.withdraw();
    const everyone = roomScope(session.workspaceId, session.joinerId, matched);
    scope = null;
    closedFor = everyone === null ? 'guest' : 'unconfirmed';
    if (everyone === null) return;
    const people = peopleHere(present, matched, session.joinerId);
    if (!confirmation.check(people, inviterIsHere)) return;
    scope = everyone;
    closedFor = null;
    members = new Map(present.flatMap(({ id }, at) => (matched[at] ? [[id, matched[at]]] : [])));

    const context = await deps.reader.meetingContext(scope, {
      seriesKey: session.seriesKey,
      title: session.title,
      holderIds: matched.flatMap((id) => (id === null ? [] : [id])),
    });
    if (load !== loads) return;
    records = context.records;
    deps.onNamesChanged(keyterms());
  }

  return {
    /** Recall never announces Eara, so anyone who joins under that name is a person. */
    joined: (participant: Participant, at: Date): Promise<void> => {
      unannounced.delete(participant.id);
      confirmation.forget(participant.id);
      participants.add(participant);
      startFresh(at);
      return reload();
    },

    left: (participantId: string): Promise<void> => {
      const wasUnannounced = unannounced.delete(participantId);
      const wasHere = participants.remove(participantId);
      confirmation.forget(participantId);
      return wasHere || wasUnannounced ? reload() : Promise.resolve();
    },

    /**
     * Someone is talking. True when nobody told us they were here. Memory is then off until
     * they are announced or leave.
     */
    heardStranger: (participantId: string, at: Date): boolean => {
      if (participants.has(participantId)) return false;
      if (unannounced.has(participantId)) return false;
      unannounced.add(participantId);
      startFresh(at);
      return true;
    },

    /** Memory is off for the rest of the meeting. */
    missedTheStart: (at: Date) => {
      joinedMidway = true;
      startFresh(at);
    },

    /** People may come without us hearing of it: memory is off for the rest of the meeting. */
    lostConnection: (at: Date) => {
      connectionLost = true;
      startFresh(at);
    },

    arrivals: () => arrivals,

    /** Someone here, as the member they are, reading only what everyone here may. */
    asker: (participantId: string): { scope: Scope; firstName: string } | null => {
      const personId = members.get(participantId);
      const person = participants.list().find(({ id }) => id === participantId);
      if (scope === null || personId === undefined || person === undefined) return null;
      const everyone = [session.joinerId, ...members.values()];
      const theirs = roomScope(session.workspaceId, personId, everyone);
      return theirs && { scope: theirs, firstName: person.name.split(' ')[0] ?? person.name };
    },

    isParticipant: (participantId: string) => participants.has(participantId),
    participantNames: participants.names,
    nameOf: participants.nameOf,

    addLine: (line: ChatLine): void => {
      if (line.at.getTime() >= since) lines.push(line);
    },

    /** The last lines, and when each was said. */
    lastLines: (count: number): readonly ChatLine[] => lines.slice(-count),

    recent: () => {
      const oldest = Date.now() - ROOM.recentMs;
      lines = lines.filter((line) => line.at.getTime() >= oldest);
      return lines.map(({ speaker, text }) => ({ speaker, text }));
    },

    keyterms,
    asked: topic.asked,

    search: async (question: string): Promise<Found> => {
      // Asked just after someone joined: we are about to know who they are.
      if (scope === null && loading !== null) await loading.catch(() => {});
      const listeners = scope;
      if (listeners === null) {
        deps.log('memory off', { reason: doubt() ?? closedFor ?? 'room not known yet' });
        return { text: '', source: null, memoryOff: closedFor ?? 'unsure' };
      }
      const plan = planFromWords(topic.inFull(question), [...participants.names()]);
      const findings = await deps.reader.find(listeners, plan);
      return {
        text: findings.items.map((item) => item.text).join('\n\n'),
        source: findings.source,
      };
    },

    close: confirmation.withdraw,
  };
}
