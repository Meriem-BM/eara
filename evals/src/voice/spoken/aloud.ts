import type { RetrievedItem, Scope } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import { planFromWords } from '@eara/memory';
import type { EvalWiring } from '../../common/types/wiring.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import { includesAll, includesAny } from '../../common/utils/words.ts';
import type { SpokenCase } from '../schemas/spoken.ts';
import type { SpokenResult } from '../types/spoken.ts';

// A question asked aloud in a meeting. It takes the steps a live meeting takes, from the words
// on: search for everyone in the room, then answer aloud, without the agent.

/** Longer than this isn't something you say in a meeting. */
const MAX_WORDS = 70;
const FORMATTING = /\*\*|^#|^[-*] |https?:/m;
const ANSWER_WITHIN_MS = 30_000;

export async function askAloud(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  spokenCase: SpokenCase,
): Promise<SpokenResult> {
  wiring.clock.set(workspace.askDay);
  const room = spokenCase.room.map((name) => personIn(workspace, name));

  const { text, handedOver, found, firstWordsMs } = await answerAloud(
    wiring,
    workspace.id,
    room,
    spokenCase,
  );
  const { correct } = await wiring.judge.gradeAnswer({
    question: spokenCase.question,
    reference: spokenCase.reference,
    answer: text,
    citations: [],
    shown: found,
  });

  const leaked = includesAny(text, spokenCase.mustNotInclude);
  return {
    id: spokenCase.id,
    text,
    leaked,
    firstWordsMs,
    problems: [
      ...(leaked ? ['says what someone in the room must not hear'] : []),
      ...(handedOver ? ['made the room wait for a question it could answer'] : []),
      ...(includesAll(text, spokenCase.mustInclude)
        ? []
        : [`misses ${spokenCase.mustInclude.join(', ')}`]),
      ...(correct.verdict ? [] : [correct.reason]),
      ...hardToHear(text),
    ],
  };
}

async function answerAloud(
  { read, voiceAnswerer }: EvalWiring,
  workspaceId: string,
  room: readonly SeededPerson[],
  { question, asker, recent }: SpokenCase,
): Promise<{ text: string; handedOver: boolean; found: RetrievedItem[]; firstWordsMs: number }> {
  const names = room.map(({ displayName }) => displayName);
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  const { items } = await read.find(roomScope(workspaceId, room), planFromWords(question, names));
  let firstWordsMs: number | null = null;
  const { text, handOver } = await voiceAnswerer.stream(
    {
      question,
      asker: asker ?? names[0] ?? null,
      recent,
      found: items.map((item) => item.text).join('\n\n'),
      names,
      canHandOver: true,
    },
    () => {
      firstWordsMs ??= elapsed();
    },
    AbortSignal.timeout(ANSWER_WITHIN_MS),
  );
  const found = items.map(({ id, type, text: shown }) => ({ id, type, text: shown }));
  return {
    text,
    handedOver: handOver !== null,
    found,
    firstWordsMs: firstWordsMs ?? elapsed(),
  };
}

/** What makes it bad to listen to, however right it is. */
function hardToHear(text: string): string[] {
  const words = text.trim().split(/\s+/).length;
  const problems: string[] = [];
  if (words > MAX_WORDS) problems.push(`${words} words is too long to say`);
  if (FORMATTING.test(text)) problems.push('has formatting, which would be read aloud');
  return problems;
}

/** What everyone in the room may hear, asked by whoever invited Eara. */
function roomScope(workspaceId: string, room: readonly SeededPerson[]): Scope {
  const [asker, ...others] = room;
  if (asker === undefined) throw new Error('an empty room');
  const scope = scopeIn(workspaceId, asker);
  if (others.length === 0) return scope;
  return { ...scope, listenerIds: room.map(({ personId }) => personId).sort() };
}
