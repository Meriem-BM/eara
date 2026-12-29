import type { MeetingSession } from '@eara/channels';
import type { MeetingRecord, Scope } from '@eara/core';
import { type MemoryReader, planFromWords } from '@eara/memory';
import { ROOM } from '../../common/constants/limits.ts';
import type { MeetingLog } from '../../common/types/log.ts';
import type { Found } from '../types/answer.ts';
import type { Participant } from '../types/room.ts';
import { keytermsFor } from './keyterms.ts';
import { createParticipants, roomScope } from './participants.ts';
import { createTopic } from './topic.ts';

// Who is listening, and what Eara may say to all of them. When someone comes, everything kept for
// the room is dropped at once, before we know who they are. All of it lives in this process only.

interface RoomDeps {
  session: MeetingSession;
  reader: MemoryReader;
  onNamesChanged(keyterms: string[]): void;
  log: MeetingLog;
}

interface Line {
  speaker: string;
  text: string;
  at: Date;
}

export function createRoom(deps: RoomDeps) {
  const { session } = deps;
  const joinerScope: Scope = { workspaceId: session.workspaceId, personId: session.joinerId };
  const participants = createParticipants();
  const topic = createTopic();

  /** We weren't listening from the start, so there may be people we never heard of. */
  let joinedMidway = false;
  let connectionLost = false;
  /** People heard talking whom Recall never announced. */
  const unannounced = new Set<string>();

  let scope: Scope | null = null;
  let guestIsHere = false;
  /** Which member each participant is. Empty while we can't tell. */
  let members = new Map<string, string>();
  /** Counts who came in: something said to the room before is not for them. */
  let arrivals = 0;
  let records: readonly MeetingRecord[] = [];
  let lines: Line[] = [];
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
    guestIsHere = false;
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
    scope = roomScope(session.workspaceId, session.joinerId, matched);
    guestIsHere = scope === null;
    if (scope === null) return;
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
      participants.add(participant);
      startFresh(at);
      return reload();
    },

    left: (participantId: string): Promise<void> => {
      const wasUnannounced = unannounced.delete(participantId);
      const wasHere = participants.remove(participantId);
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

    addLine: (line: Line): void => {
      if (line.at.getTime() >= since) lines.push(line);
    },

    /** The last lines, and when each was said. */
    lastLines: (count: number): readonly Line[] => lines.slice(-count),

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
        const reason = doubt() ?? (guestIsHere ? 'someone we do not know' : 'room not known yet');
        deps.log('memory off', { reason });
        return { text: '', source: null, memoryOff: guestIsHere ? 'guest' : 'unsure' };
      }
      const plan = planFromWords(topic.inFull(question), [...participants.names()]);
      const findings = await deps.reader.find(listeners, plan);
      return {
        text: findings.items.map((item) => item.text).join('\n\n'),
        source: findings.source,
      };
    },
  };
}
