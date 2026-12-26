import type {
  ConversationLine,
  Embedder,
  EntityKind,
  ExtractionOutput,
  Extractor,
} from '@eara/core';
import { nameKey } from '@eara/core';
import { buildEmbedText, embedAll } from '../../common/embedding.ts';
import type { WriteDeps } from '../../deps.ts';
import { sha256Hex } from '../../utils/hash.ts';
import { at } from '../../utils/lists.ts';
import type { Batch } from '../batch.ts';
import type { Participant } from '../people/participants.ts';
import { chunkLimitsFor, chunkTurns, type EpisodeChunk, linesOf } from './chunks.ts';
import { type CheckedRecord, checkExtraction } from './grounding.ts';

// Everything that calls a model happens here, before a transaction is open.

/** Keeps a long meeting from using the whole model budget at once. */
const MAX_PARALLEL_EXTRACTIONS = 4;

interface HashedChunk {
  chunk: EpisodeChunk;
  contentHash: string;
}

export interface PreparedEpisode extends HashedChunk {
  embedding: Float32Array;
}

interface FoundRecord {
  /** Its people are name keys here. They become person ids when it is saved. */
  checked: CheckedRecord;
  episodeIndex: number;
}

export interface PreparedRecord extends FoundRecord {
  embedText: string;
  embedding: Float32Array;
}

interface NamedEntity {
  name: string;
  kind: EntityKind;
}

export interface PreparedEntity extends NamedEntity {
  embedding: Float32Array;
}

export interface PreparedBatch {
  participants: Participant[];
  episodes: PreparedEpisode[];
  records: PreparedRecord[];
  entities: PreparedEntity[];
}

/** Cuts a batch into episodes, finds the records in them, and embeds both. */
export async function prepareBatch(
  { embedder, extractor }: Pick<WriteDeps, 'embedder' | 'extractor'>,
  batch: Batch,
  /** The thread's last saved episode, when there is one to read as context. */
  previousEpisode: ConversationLine[],
): Promise<PreparedBatch> {
  const chunks = await uniqueChunks(chunkTurns(batch.turns, chunkLimitsFor(batch.channel)));
  const episodes = await embedEpisodes(embedder, chunks);
  const found = await findRecords(extractor, batch, chunks, previousEpisode);

  return {
    participants: batch.participants,
    episodes,
    records: await embedRecords(embedder, found, batch.participants),
    entities: await embedEntities(embedder, found),
  };
}

/**
 * Leaves out a chunk that repeats. Messages are hashed with their ids, because "ok" today and
 * "ok" tomorrow are two messages.
 */
async function uniqueChunks(chunks: readonly EpisodeChunk[]): Promise<HashedChunk[]> {
  const unique = new Map<string, HashedChunk>();
  for (const chunk of chunks) {
    const messageIds = chunk.turns.flatMap((turn) => turn.messageId ?? []);
    const contentHash = await sha256Hex(
      messageIds.length === 0 ? chunk.content : `${chunk.content}\n${messageIds.join(',')}`,
    );
    if (!unique.has(contentHash)) unique.set(contentHash, { chunk, contentHash });
  }
  return [...unique.values()];
}

async function findRecords(
  extractor: Extractor,
  batch: Batch,
  chunks: readonly HashedChunk[],
  previousEpisode: ConversationLine[],
): Promise<FoundRecord[]> {
  const names = batch.participants.map(({ name }) => name);
  const known = new Set(names.map(nameKey));
  const personIdFor = (name: string) => (known.has(nameKey(name)) ? nameKey(name) : undefined);

  const outputs = await extractInParallel(chunks.length, (index) => {
    const previous = chunks[index - 1];
    return extractor.extract({
      channel: batch.channel,
      title: batch.title,
      participants: names,
      episode: linesOf(at(chunks, index).chunk, batch.base),
      previousEpisode: previous ? linesOf(previous.chunk, batch.base) : previousEpisode,
    });
  });

  return chunks.flatMap(({ chunk }, episodeIndex) => {
    const { records } = at(outputs, episodeIndex);
    const { accepted } = checkExtraction(records, { chunk, batchStart: batch.base, personIdFor });
    return accepted.map((checked) => ({ checked, episodeIndex }));
  });
}

async function extractInParallel(
  count: number,
  extract: (index: number) => Promise<ExtractionOutput>,
): Promise<ExtractionOutput[]> {
  const results: ExtractionOutput[] = [];
  let next = 0;

  async function worker() {
    while (next < count) {
      const index = next++;
      try {
        results[index] = await extract(index);
      } catch (error) {
        // Stops the others from starting more. The whole batch is tried again later.
        next = count;
        throw error;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(count, MAX_PARALLEL_EXTRACTIONS) }, worker));
  return results;
}

async function embedEpisodes(
  embedder: Embedder,
  chunks: readonly HashedChunk[],
): Promise<PreparedEpisode[]> {
  const embeddings = await embedAll(
    embedder,
    chunks.map(({ chunk }) => chunk.content),
  );
  return chunks.map((hashed, index) => ({ ...hashed, embedding: at(embeddings, index) }));
}

async function embedRecords(
  embedder: Embedder,
  found: readonly FoundRecord[],
  participants: readonly Participant[],
): Promise<PreparedRecord[]> {
  const nameByKey = new Map(participants.map(({ name }) => [nameKey(name), name]));
  const texts = found.map(({ checked: { extracted, assertedBy, heldBy, validFrom } }) =>
    buildEmbedText({
      content: extracted.content,
      entityNames: extracted.entities.map(({ name }) => name),
      personNames: [assertedBy, heldBy].flatMap((key) =>
        key === null ? [] : (nameByKey.get(key) ?? []),
      ),
      date: validFrom,
    }),
  );
  const embeddings = await embedAll(embedder, texts);
  return found.map((record, index) => ({
    ...record,
    embedText: at(texts, index),
    embedding: at(embeddings, index),
  }));
}

/** Embeds each entity once, however it is capitalised. The first kind given is kept. */
async function embedEntities(
  embedder: Embedder,
  found: readonly FoundRecord[],
): Promise<PreparedEntity[]> {
  const byKey = new Map<string, NamedEntity>();
  for (const { name, kind } of found.flatMap(({ checked }) => checked.extracted.entities)) {
    if (!byKey.has(nameKey(name))) byKey.set(nameKey(name), { name: name.trim(), kind });
  }

  const entities = [...byKey.values()];
  const embeddings = await embedAll(
    embedder,
    entities.map(({ name }) => name),
  );
  return entities.map((entity, index) => ({ ...entity, embedding: at(embeddings, index) }));
}
