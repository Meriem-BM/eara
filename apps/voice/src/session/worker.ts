import type { Question } from '@eara/agent';
import { type AgentReply, isEaraError, type Scope } from '@eara/core';
import type { Work, Worker, WorkResult } from '@eara/voice';
import { ROOM } from '../common/constants/limits.ts';
import { NONE_LEFT, noteThis, sourceLine } from '../common/constants/phrases.ts';
import type { createRoom } from './room/room.ts';

// The agent, working in the background of a meeting. It is asked as the person who asked, with only
// what everyone in the room may see.

/** More than this and nobody opens them. */
const MAX_SOURCES = 3;

interface AgentWorkerDeps {
  ask(question: Question): Promise<AgentReply>;
  room: Pick<ReturnType<typeof createRoom>, 'asker' | 'lastLines'>;
  /** The start of every request's conversation. Changes when someone joins. */
  roomRef(): string;
  title: string;
}

export function createAgentWorker({ ask, room, roomRef, title }: AgentWorkerDeps): Worker {
  /**
   * Who heard each request. A reply keeps it when someone left since: it is never more than those
   * still here may see, and the agent finds its question again only with the same listeners.
   */
  const scopes = new Map<number, Scope>();

  async function run({
    asker,
    question,
    kind,
    thread,
    signal,
    onChange,
  }: Work): Promise<WorkResult> {
    const person = room.asker(asker);
    if (person === null) return { kind: 'failed' };
    const scope = (kind === 'reply' ? scopes.get(thread) : undefined) ?? person.scope;
    scopes.set(thread, scope);
    try {
      const reply = await ask({
        scope,
        surface: 'voice',
        origin: 'voice',
        channelRef: `${roomRef()}${thread}`,
        question: kind === 'later' ? noteThis(question) : question,
        signal,
        onChange,
        place: { kind: 'group', name: title },
        recentMessages: room.lastLines(ROOM.linesForAgent),
        meeting: { roomRef: roomRef(), title },
      });
      return resultOf(reply);
    } catch (error) {
      if (isEaraError(error) && error.code === 'limit_reached') {
        return { kind: 'refused', text: NONE_LEFT };
      }
      throw error;
    }
  }

  return {
    run,
    // Null for a guest, and while we can't tell who is here.
    nameOf: (asker) => room.asker(asker)?.firstName ?? null,
    offersLater: true,
  };
}

function resultOf(reply: AgentReply): WorkResult {
  switch (reply.outcome) {
    case 'needs_approval':
      return { kind: 'needs_approval', text: reply.answer };
    case 'needs_clarification':
      return { kind: 'needs_answer', text: reply.answer };
    case 'budget_exhausted':
    case 'unavailable':
    case 'escalated':
      return { kind: 'failed' };
    default:
      return { kind: 'answer', text: reply.answer, note: sourcesOf(reply) };
  }
}

/** Where an answer comes from, for the meeting's chat. Null when nothing was cited. */
function sourcesOf({ citations }: Pick<AgentReply, 'citations'>): string | null {
  const lines = citations.flatMap((citation) => {
    if (citation.type === 'web') return [`Source: ${citation.url}`];
    return citation.source === null ? [] : [sourceLine(citation.source)];
  });
  return lines.length === 0 ? null : [...new Set(lines)].slice(0, MAX_SOURCES).join('\n');
}
