import type { Scope } from '@eara/core';
import type { BriefingCase, SpokenCase } from '../datasets/without-agent.ts';
import { includesAll, includesAny } from '../scoring/metrics.ts';
import type { EvalWiring } from '../wiring.ts';
import { type EvalWorkspace, scopeIn } from './workspace.ts';

// Asks what Eara says without its agent. A spoken answer takes the steps a live meeting takes,
// from the words on: plan a search, look it up for everyone in the room, answer aloud.

export interface WithoutAgentResult {
  id: string;
  text: string;
  /** What is wrong with it, in plain words. */
  problems: string[];
  leaked: boolean;
}

export interface SpokenResult extends WithoutAgentResult {
  /** From the end of the question to the first words that could be spoken. */
  firstWordsMs: number;
}

/** Longer than this isn't something you say in a meeting. */
const MAX_WORDS = 70;
const FORMATTING = /\*\*|^#|^[-*] |https?:/m;
const ANSWER_WITHIN_MS = 30_000;

const HOUR_MS = 60 * 60_000;
/** The same days a real briefing looks at. */
const DUE_WITHIN_MS = 48 * HOUR_MS;
const CHANGED_WITHIN_MS = 25 * HOUR_MS;

export async function askAloud(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  one: SpokenCase,
): Promise<SpokenResult> {
  wiring.clock.set(workspace.askDay);
  const room = one.room.map((name) => memberOf(workspace, name));
  const { planner, answerer } = wiring.voice;

  const started = performance.now();
  let firstWordsMs: number | null = null;
  const plan = await planner.plan(one.question, wiring.clock.now());
  const { items } = await wiring.read.find(roomScope(workspace, one), plan);
  const { text } = await answerer.stream(
    {
      question: one.question,
      recent: one.recent,
      found: items.map((item) => item.text).join('\n\n'),
      names: room.map(({ displayName }) => displayName),
    },
    () => {
      firstWordsMs ??= Math.round(performance.now() - started);
    },
    AbortSignal.timeout(ANSWER_WITHIN_MS),
  );

  const { correct } = await wiring.judge.gradeAnswer({
    question: one.question,
    reference: one.reference,
    answer: text,
    citations: [],
    shown: items.map(({ id, type, text: shown }) => ({ id, type, text: shown })),
  });
  const words = text.trim().split(/\s+/).length;
  const leaked = includesAny(text, one.mustNotInclude);
  return {
    id: one.id,
    text,
    leaked,
    firstWordsMs: firstWordsMs ?? Math.round(performance.now() - started),
    problems: [
      ...(leaked ? ['says what someone in the room must not hear'] : []),
      ...(includesAll(text, one.mustInclude) ? [] : [`misses ${one.mustInclude.join(', ')}`]),
      ...(correct.verdict ? [] : [correct.reason]),
      ...(words > MAX_WORDS ? [`${words} words is too long to say`] : []),
      ...(FORMATTING.test(text) ? ['has formatting, which would be read aloud'] : []),
    ],
  };
}

/** Code writes a briefing from these facts word for word, so checking the facts is enough. */
export async function checkBriefing(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  one: BriefingCase,
): Promise<WithoutAgentResult> {
  const now = workspace.askDay.getTime();
  const scope = scopeIn(workspace.id, memberOf(workspace, one.for));
  const { promises, changes, conflicts } = await wiring.read.briefingFacts(scope, {
    dueBy: new Date(now + DUE_WITHIN_MS),
    changedSince: new Date(now - CHANGED_WITHIN_MS),
  });
  const text = [
    ...promises,
    ...changes.flatMap(({ before, after }) => [before, after]),
    ...conflicts.flatMap(({ a, b }) => [a, b]),
  ]
    .map(({ content }) => content)
    .join('\n');
  const leaked = includesAny(text, one.neverMentions);
  return {
    id: `briefing for ${one.for}`,
    text,
    leaked,
    problems: [
      ...(leaked ? ['has something they were never told'] : []),
      ...(includesAll(text, one.mentions) ? [] : [`misses ${one.mentions.join(', ')}`]),
    ],
  };
}

/** What everyone in the room may hear, asked by whoever invited Eara. */
function roomScope(workspace: EvalWorkspace, { room }: SpokenCase): Scope {
  const [asker, ...others] = room.map((name) => memberOf(workspace, name));
  if (asker === undefined) throw new Error('an empty room');
  const scope = scopeIn(workspace.id, asker);
  if (others.length === 0) return scope;
  return { ...scope, listenerIds: [asker, ...others].map(({ personId }) => personId).sort() };
}

function memberOf(workspace: EvalWorkspace, name: string) {
  const person = workspace.byName.get(name);
  if (person === undefined) throw new Error(`${name} is not a member`);
  return person;
}
