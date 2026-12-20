import type {
  Answer,
  AnswerOutput,
  AnswerSurface,
  AskInput,
  Citation,
  Findings,
  QueryPlan,
  Receipt,
  Scope,
} from '@eara/core';
import { findMember } from '../common/members.ts';
import { redactSensitive } from '../common/sensitive.ts';
import { describeSource } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';
import { checkAnswer, verifyCitations } from './answer/citations.ts';
import { buildItems } from './answer/items.ts';
import { retrieve } from './search/retrieve.ts';
import { searchWindow } from './search/window.ts';

// Asking memory: with its answer (ask), without it (find, for live voice), or as receipts
// for the agent; and checking what an answer cites (cite). Every read is in the asker's scope.

/**
 * Model calls (plan, embed, answer) run outside any transaction; every
 * read runs in the asker's scope, so RLS decides what can be found at all.
 */
export async function ask(
  deps: ReadDeps,
  scope: Scope,
  asked: AskInput,
  surface: AnswerSurface,
): Promise<Answer> {
  const started = deps.clock.now();
  // A secret in the question isn't sent to a model or saved; one in the answer isn't sent.
  const input = { ...asked, question: redactSensitive(asked.question).text };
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
  const answered = checkAnswer(output, items, retrieval);
  const checked = { ...answered, answer: redactSensitive(answered.answer).text };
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
async function search(deps: ReadDeps, scope: Scope, input: AskInput, started: Date) {
  const plan = await deps.planner.plan(input.question, started);
  return searchWithPlan(deps, scope, plan, input.asOf, started);
}

/** Read with a plan already made: the planner's, or one the agent wrote itself. */
async function searchWithPlan(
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

/**
 * Ask without its answer step, for live voice: the voice model answers from these
 * items itself, which saves a second model call (~2 s) a person would hear as silence.
 * The same plan, the same scope and the same items as ask, so it can't see more.
 */
export async function find(deps: ReadDeps, scope: Scope, input: AskInput): Promise<Findings> {
  await findMember(deps, scope);
  const { retrieval, items } = await search(deps, scope, input, deps.clock.now());
  const [best] = retrieval.ranked;
  const source =
    best === undefined ? undefined : retrieval.sources.find((s) => s.recordId === best.id);
  return {
    items,
    source:
      source === undefined
        ? null
        : describeSource(source.episode, retrieval.threads, source.charStart),
  };
}

/** Ask's retrieval with a plan the caller wrote, as receipts: what the agent may cite. */
export async function searchReceipts(
  deps: ReadDeps,
  scope: Scope,
  plan: QueryPlan,
  asOf?: Date,
): Promise<Receipt[]> {
  const { retrieval, items } = await searchWithPlan(deps, scope, plan, asOf, deps.clock.now());
  const kinds = new Map(
    [...retrieval.ranked, ...retrieval.related].map((record) => [record.id, record.kind]),
  );
  return items.map((item) => ({ ...item, recordKind: kinds.get(item.id) ?? null }));
}

/**
 * The cited quotes that check out, read again in the asker's scope at answer time:
 * a record or excerpt they can no longer see gives no citation, and neither does a
 * quote that isn't in what they were shown.
 */
export function cite(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  cited: readonly { receipt: Receipt; quote: string }[],
): Promise<Citation[]> {
  if (cited.length === 0) return Promise.resolve([]);
  const idsOf = (type: Receipt['type']) => [
    ...new Set(
      cited.filter(({ receipt }) => receipt.type === type).map(({ receipt }) => receipt.id),
    ),
  ];
  return deps.scopedStore.withScope(scope, async (tx) => {
    const visible = new Set(
      (await tx.getRecords(idsOf('record'), null)).map((record) => record.id),
    );
    const sources = await tx.listRecordSources([...visible]);
    const episodes = await tx.getEpisodes(idsOf('episode'));
    const threadIds = [
      ...new Set([
        ...sources.map((source) => source.episode.threadId),
        ...episodes.map((episode) => episode.threadId),
      ]),
    ];
    const threads = new Map((await tx.listVisibleThreads(threadIds)).map((t) => [t.id, t]));
    const usable = cited.filter(
      ({ receipt }) => receipt.type === 'episode' || visible.has(receipt.id),
    );
    return verifyCitations(
      usable.map(({ receipt, quote }) => ({ item: receipt, quote })),
      { sources, episodes, threads },
    );
  });
}
