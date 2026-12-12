import type { MeetingSession } from '@eara/channels';
import type { Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { Found } from './answer.ts';
import { roomScope } from './listeners.ts';
import { keytermsFor } from './names.ts';
import { createWorkingMemory, type Line } from './working-memory.ts';

// Who is listening, and what Eara may say to all of them. The scope is recomputed
// whenever someone joins or leaves; a newcomer empties working memory at once, so
// nothing they may not see is said before the reload finishes.

export interface RoomDeps {
  session: MeetingSession;
  reader: MemoryReader;
  /** Recall lists the bot itself as a participant. */
  botName: string;
  onNamesChanged(keyterms: string[]): void;
}

const RECENT_MS = 5 * 60_000;

export function createRoom(deps: RoomDeps) {
  const { session } = deps;
  const joinerScope: Scope = { workspaceId: session.workspaceId, personId: session.joinerId };
  const participants = new Map<string, { name: string; email: string | null }>();
  /** Kept in step with `participants`: the floor reads it live ("Ira" in the call is not Eara). */
  const participantNames = new Set<string>();
  const syncNames = () => {
    participantNames.clear();
    for (const person of participants.values()) participantNames.add(person.name);
  };
  const memory = createWorkingMemory({ records: [], loadedAt: new Date() });
  let scope: Scope | null = null;
  let loads = 0;

  const keyterms = () =>
    keytermsFor({
      participants: [...participants.values()].map((person) => person.name),
      title: session.title,
      records: memory.records().map((item) => item.record.content),
    });

  async function reload() {
    const load = ++loads;
    const people = [...participants.values()];
    const matched = await deps.reader.matchParticipants(joinerScope, people);
    if (load !== loads) return;
    scope = roomScope(session.workspaceId, session.joinerId, matched);
    if (scope === null) return;
    const context = await deps.reader.meetingContext(scope, {
      seriesKey: session.seriesKey,
      title: session.title,
      holderIds: matched.flatMap((id) => (id === null ? [] : [id])),
    });
    if (load !== loads) return;
    memory.replace(context);
    deps.onNamesChanged(keyterms());
  }

  return {
    joined: (participant: { id: string; name: string; email: string | null }) => {
      if (participant.name === deps.botName) return Promise.resolve();
      participants.set(participant.id, { name: participant.name, email: participant.email });
      syncNames();
      // Before Eara says another word: nothing loaded for the old room may be said.
      memory.keepOnly(new Set());
      scope = null;
      deps.onNamesChanged(keyterms());
      return reload();
    },

    left: (participantId: string) => {
      if (!participants.delete(participantId)) return Promise.resolve();
      syncNames();
      return reload();
    },

    nameOf: (participantId: string) => participants.get(participantId)?.name ?? null,
    isParticipant: (participantId: string) => participants.has(participantId),
    participantNames: (): ReadonlySet<string> => participantNames,

    addLine: (line: Line) => memory.addLine(line),
    recent: () =>
      memory
        .recentLines(RECENT_MS, new Date())
        .map((line) => ({ speaker: line.speaker, text: line.text })),
    keyterms,

    /**
     * Memory's own search (plan, read in the room's scope, current versions first), the
     * same as ask uses; the voice model answers from it. Nothing when memory is off.
     */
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
