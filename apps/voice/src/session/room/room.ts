import type { MeetingSession } from '@eara/channels';
import type { MeetingRecord, Scope } from '@eara/core';
import { type MemoryReader, planFromWords } from '@eara/memory';
import { ROOM } from '../../common/constants/limits.ts';
import type { MeetingLog } from '../../common/log.ts';
import type { Found } from '../answer/search.ts';
import { keytermsFor } from './keyterms.ts';
import { createParticipants, type Participant, roomScope } from './participants.ts';
import { createTopic } from './topic.ts';

// Who is listening, and what Eara may say to all of them. When someone comes, everything
// kept for the room is dropped at once, so nothing they may not see is said while we find
// out who they are. All of it lives in this process only, until the meeting ends.

export interface RoomDeps {
  session: MeetingSession;
  reader: MemoryReader;
  onNamesChanged(keyterms: string[]): void;
  log: MeetingLog;
}

export interface Line {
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
  let records: readonly MeetingRecord[] = [];
  let lines: Line[] = [];
  let loads = 0;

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

  function startFresh() {
    loads += 1;
    scope = null;
    guestIsHere = false;
    records = [];
    lines = [];
    topic.forget();
    deps.onNamesChanged(keyterms());
  }

  async function reload(): Promise<void> {
    if (doubt() !== null || participants.list().length === 0) return;
    loads += 1;
    const load = loads;
    const matched = await deps.reader.matchParticipants(joinerScope, participants.list());
    if (load !== loads) return;
    scope = roomScope(session.workspaceId, session.joinerId, matched);
    guestIsHere = scope === null;
    if (scope === null) return;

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
    joined: (participant: Participant): Promise<void> => {
      unannounced.delete(participant.id);
      participants.add(participant);
      startFresh();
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
    heardStranger: (participantId: string): boolean => {
      if (participants.has(participantId)) return false;
      if (unannounced.has(participantId)) return false;
      unannounced.add(participantId);
      startFresh();
      return true;
    },

    /** Memory is off for the rest of the meeting. */
    missedTheStart: () => {
      joinedMidway = true;
      startFresh();
    },

    /** People may come without us hearing of it: memory is off for the rest of the meeting. */
    lostConnection: () => {
      connectionLost = true;
      startFresh();
    },

    isParticipant: (participantId: string) => participants.has(participantId),
    participantNames: participants.names,

    addLine: (line: Line): void => {
      lines.push(line);
    },

    recent: () => {
      const since = Date.now() - ROOM.recentMs;
      lines = lines.filter((line) => line.at.getTime() >= since);
      return lines.map(({ speaker, text }) => ({ speaker, text }));
    },

    keyterms,
    asked: topic.asked,

    search: async (question: string): Promise<Found> => {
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
