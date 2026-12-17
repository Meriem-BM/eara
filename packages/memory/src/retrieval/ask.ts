import {
  type Answer,
  type AnswerOutput,
  type AnswerSurface,
  type AskInput,
  EaraError,
  type Person,
  type QueryPlan,
  type Scope,
} from '@eara/core';
import type { ReadDeps } from '../deps.ts';
import { checkAnswer } from './answer/citations.ts';
import { buildItems } from './answer/items.ts';
import { retrieve } from './search/retrieve.ts';
import { searchWindow } from './search/window.ts';

/**
 * Model calls (plan, embed, answer) run outside any transaction; every
 * read runs in the asker's scope, so RLS decides what can be found at all.
 */
export async function ask(
  deps: ReadDeps,
  scope: Scope,
  input: AskInput,
  surface: AnswerSurface,
): Promise<Answer> {
  const started = deps.clock.now();
  const asker = await findMember(deps, scope);
  const { window, retrieval, items } = await search(deps, scope, input, started);
  // Nothing visible to go on: abstain without asking a model to make something up.
  const output: AnswerOutput | null =
    items.length === 0
      ? null
      : await deps.answerer.answer({
          question: input.question,
          askerName: asker.displayName,
          today: started,
          ...(window.asOf === null ? {} : { asOf: window.asOf }),
          items,
        });
  const checked = checkAnswer(output, items, retrieval);
  const latencyMs = deps.clock.now().getTime() - started.getTime();

  await deps.scopedStore.withScope(scope, (tx) =>
    tx.insertAnswer({
      id: deps.ids.uuid(),
      surface,
      question: input.question,
      answer: checked.answer,
      abstained: checked.abstained,
      recordIds: items.filter((item) => item.type === 'record').map((item) => item.id),
      episodeIds: items.filter((item) => item.type === 'episode').map((item) => item.id),
      model: deps.answerer.version,
      latencyMs,
      createdAt: deps.clock.now(),
    }),
  );
  return { ...checked, latencyMs };
}

/** Plan the question, then read in the asker's scope: what both ask and find work from. */
export async function search(deps: ReadDeps, scope: Scope, input: AskInput, started: Date) {
  const plan = await deps.planner.plan(input.question, started);
  return searchWithPlan(deps, scope, plan, input.asOf, started);
}

/** Read with a plan already made: the planner's, or one the agent wrote itself. */
export async function searchWithPlan(
  deps: ReadDeps,
  scope: Scope,
  plan: QueryPlan,
  asOf: Date | undefined,
  now: Date,
) {
  const window = searchWindow(plan, asOf, now);
  const [embedding] = await deps.embedder.embed([plan.searchText]);
  if (embedding === undefined) throw new Error('embedder returned no vector');
  const retrieval = await deps.scopedStore.withScope(scope, (tx) =>
    retrieve(tx, plan, window, embedding, scope.personId),
  );
  return { window, retrieval, items: buildItems(retrieval) };
}

/** Like ingest: only workspace members (people who can log in) may ask. */
export async function findMember(deps: ReadDeps, scope: Scope): Promise<Person> {
  const person = await deps.scopedStore.withScope(scope, (tx) => tx.findPerson(scope.personId));
  if (person === null || person.userId === null) {
    throw new EaraError('forbidden', 'only workspace members can ask');
  }
  return person;
}
