import type { MeetingSession } from '@eara/channels';
import type { Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { ROOM } from '../../common/constants/limits.ts';
import type { Found } from '../answer/search.ts';
import { keytermsFor } from './keyterms.ts';
import { createNotes, type Line } from './notes.ts';
import { createParticipants, type Participant } from './participants.ts';
import { roomScope } from './scope.ts';

// Who is listening, and what Eara may say to all of them. The scope is recomputed
// whenever someone joins or leaves; a newcomer empties the notes at once, so
// nothing they may not see is said before the reload finishes.

export interface RoomDeps {
  session: MeetingSession;
  reader: MemoryReader;
  /** Recall lists the bot itself as a participant. */
  botName: string;
  onNamesChanged(keyterms: string[]): void;
}

export function createRoom(deps: RoomDeps) {
  const { session } = deps;
  const joinerScope: Scope = { workspaceId: session.workspaceId, personId: session.joinerId };
  const participants = createParticipants();
  const notes = createNotes({ records: [], loadedAt: new Date() });
  let scope: Scope | null = null;
  let loads = 0;

  const keyterms = () =>
    keytermsFor({
      participants: participants.list().map((person) => person.name),
      title: session.title,
      records: notes.records().map((item) => item.record.content),
    });

  async function reload() {
    const load = ++loads;
    const matched = await deps.reader.matchParticipants(joinerScope, participants.list());
    if (load !== loads) return;
    scope = roomScope(session.workspaceId, session.joinerId, matched);
    if (scope === null) return;
    const context = await deps.reader.meetingContext(scope, {
      seriesKey: session.seriesKey,
      title: session.title,
      holderIds: matched.flatMap((id) => (id === null ? [] : [id])),
    });
    if (load !== loads) return;
    notes.replace(context);
    deps.onNamesChanged(keyterms());
  }

  return {
    joined: (participant: Participant) => {
      if (participant.name === deps.botName) return Promise.resolve();
      participants.add(participant);
      notes.keepOnly(new Set());
      scope = null;
      deps.onNamesChanged(keyterms());
      return reload();
    },

    left: (participantId: string) => {
      return participants.remove(participantId) ? reload() : Promise.resolve();
    },

    isParticipant: (participantId: string) => participants.has(participantId),
    participantNames: participants.names,

    addLine: (line: Line) => notes.addLine(line),
    recent: () =>
      notes
        .recentLines(ROOM.recentMs, new Date())
        .map((line) => ({ speaker: line.speaker, text: line.text })),
    keyterms,

    search: async (question: string): Promise<Found> => {
      if (scope === null) return { text: '', source: null };
      const findings = await deps.reader.find(scope, { question });
      return {
        text: findings.items.map((item) => item.text).join('\n\n'),
        source: findings.source,
      };
    },
  };
}
