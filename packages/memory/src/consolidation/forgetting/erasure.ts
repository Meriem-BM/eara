import type { BufferedMessage, Episode, Person, RecordWithSources } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { EditDeps } from '../../deps.ts';
import { sha256Hex } from '../../utils/hash.ts';
import {
  groupByEpisode,
  isCovered,
  isEmptied,
  mask,
  maskWords,
  type Span,
  spanOf,
} from './masking.ts';
import { applyRemoval, planRemoval, type RemovalPlan } from './removal.ts';

// Finds every place where some words were kept, and erases them there.

/** What the asker wants forgotten and is allowed to forget. */
export interface Chosen {
  records: RecordWithSources[];
  /** Messages we haven't read yet. */
  waiting: BufferedMessage[];
  /** Messages we have already read, and where they are. */
  messages: { episode: Episode; spans: Span[] }[];
}

/** Everything that has to change. */
export interface Erasure {
  removal: RemovalPlan;
  rewrites: { episode: Episode; content: string }[];
  /** Episodes with nothing left in them. */
  emptied: Episode[];
  /** Other records that quote the same words. They stay, without the quote. */
  unquote: { recordId: string; episodeId: string }[];
  waiting: BufferedMessage[];
  words: string[];
}

/** Anyone could have written something shorter than this, so we don't search for it. */
const TELLING_CHARS = 12;

/** Changes nothing. `askedWith` are the messages that asked for this, which are erased too. */
export async function planErasure(
  tx: SystemTx,
  { records, waiting, messages }: Chosen,
  askedWith: readonly string[],
): Promise<Erasure> {
  const inMessages = messages.map(({ episode, spans }) => ({ episodeId: episode.id, spans }));
  const inQuotes = records
    .flatMap(({ sources }) => sources)
    .flatMap((source) => {
      const span = spanOf(source);
      return span === null ? [] : [{ episodeId: source.episodeId, spans: [span] }];
    });
  const messageSpans = groupByEpisode(inMessages);
  const allSpans = groupByEpisode([...inMessages, ...inQuotes]);

  const episodeIds = [...allSpans.keys()];
  const episodes = await tx.findEpisodes(episodeIds);
  const touched = await tx.listRecordsWithSources({ episodeIds });

  // A record goes if it was asked for, or if it came from a message that goes.
  const forgotten = new Set(records.map(({ record }) => record.id));
  const removal = planRemoval(
    touched,
    (record, source) => forgotten.has(record.id) || isCovered(messageSpans, source),
  );
  const unquote = touched
    .filter(({ record }) => !forgotten.has(record.id))
    .flatMap(({ record, sources }) =>
      sources
        .filter((source) => isCovered(allSpans, source) && !isCovered(messageSpans, source))
        .map(({ episodeId }) => ({ recordId: record.id, episodeId })),
    );

  const spansIn = ({ id }: Episode) => allSpans.get(id) ?? [];
  const masked = episodes.map((episode) => ({
    episode,
    content: mask(episode.content, spansIn(episode)),
  }));
  return {
    removal,
    unquote,
    waiting,
    rewrites: masked.filter(({ episode, content }) => !isEmptied(episode, content)),
    emptied: masked
      .filter(({ episode, content }) => isEmptied(episode, content))
      .map(({ episode }) => episode),
    words: [
      ...episodes.flatMap((episode) =>
        spansIn(episode).map(({ start, end }) => episode.content.slice(start, end)),
      ),
      ...removal.retract.map(({ content }) => content),
      ...waiting.map(({ payload }) => payload.message.text.trim()),
      ...askedWith,
    ],
  };
}

/** `embedded` has the embedding of each rewritten episode, by its new text. */
export async function erase(
  tx: SystemTx,
  deps: EditDeps,
  asker: Person,
  erasure: Erasure,
  embedded: ReadonlyMap<string, Float32Array>,
): Promise<void> {
  const now = deps.clock.now();
  const { removal, unquote, rewrites, emptied, words } = erasure;

  await applyRemoval(tx, deps, removal, now);
  for (const { recordId, episodeId } of unquote) await tx.clearSourceQuote(recordId, episodeId);
  for (const { episode, content } of rewrites) {
    const embedding = embedded.get(content);
    if (embedding === undefined) throw new Error('a rewritten episode was not embedded');
    const contentHash = await sha256Hex(`${episode.id}\n${content}`);
    await tx.rewriteEpisode({ id: episode.id, content, contentHash, embedding });
  }
  await tx.eraseEpisodes({ episodeIds: emptied.map(({ id }) => id) }, now);

  const changed = [...rewrites.map(({ episode }) => episode), ...emptied];
  // Dropped first, because it finds them by words that are covered next.
  await dropWaiting(tx, asker, erasure, now);
  await maskReceived(tx, changed, words);
  await tx.forgetInRuns({
    itemIds: [...removal.retract, ...changed].map(({ id }) => id),
    personId: asker.id,
    words: words.filter(isTelling),
  });
}

/** Covers the words in the messages as we received them from the channel. */
async function maskReceived(
  tx: SystemTx,
  episodes: readonly Episode[],
  words: readonly string[],
): Promise<void> {
  const telling = words.filter(isTelling);
  for (const threadId of new Set(episodes.map((episode) => episode.threadId))) {
    const thread = await tx.findThread(threadId);
    if (thread === null) continue;
    for (const { id, payload, waiting } of await tx.listBuffered(
      thread.channel,
      thread.externalId,
    )) {
      const { text } = payload.message;
      // A message we haven't read is a different one, so a short word in it stays.
      const masked = maskWords(text, waiting ? telling : words);
      if (masked !== text) await tx.setBufferedText(id, masked);
    }
  }
}

/** Drops the messages that were chosen, and any that say the same words again. */
async function dropWaiting(
  tx: SystemTx,
  asker: Person,
  { waiting, words }: Erasure,
  now: Date,
): Promise<void> {
  const telling = words.filter(isTelling);
  const saidAgain = (await tx.listWaiting(asker.id))
    .filter(isPrivate)
    .filter(({ payload }) => telling.some((said) => payload.message.text.includes(said)));
  await tx.dropBuffered(
    [...waiting, ...saidAgain].map(({ id }) => id),
    now,
  );
}

/** Written to Eara alone. */
export const isPrivate = ({ payload }: BufferedMessage): boolean =>
  payload.audience.length <= 1 &&
  payload.keepEarlierAudience !== true &&
  payload.sharedWithCompany !== true;

const isTelling = (words: string): boolean => words.length >= TELLING_CHARS;
