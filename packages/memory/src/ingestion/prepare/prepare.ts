import type { ConversationLine, EntityKind } from '@eara/core';
import { sha256Hex } from '../../common/hash.ts';
import type { WriteDeps } from '../../deps.ts';
import type { Batch } from '../batch.ts';
import { nameKey, type Participant } from '../people/collect.ts';
import { type CheckedRecord, checkExtraction } from './checks.ts';
import { chunkLimitsFor, chunkTurns, type EpisodeChunk } from './chunk.ts';
import { embedAll } from './embed.ts';
import { buildEmbedText } from './embed-text.ts';
import { linesOf } from './lines.ts';

export interface PreparedEpisode {
  chunk: EpisodeChunk;
  contentHash: string;
  embedding: Float32Array;
}

export interface PreparedRecord {
  /** assertedBy / heldBy here are participant name keys; mapped to person ids inside the transaction. */
  checked: CheckedRecord;
  episodeIndex: number;
  embedText: string;
  embedding: Float32Array;
}

export interface PreparedEntity {
  name: string;
  kind: EntityKind;
  embedding: Float32Array;
}

export interface PreparedBatch {
  participants: Participant[];
  episodes: PreparedEpisode[];
  records: PreparedRecord[];
  entities: PreparedEntity[];
}

type Deps = Pick<WriteDeps, 'embedder' | 'extractor'>;

/** Extract and embed before taking the workspace lock; resolution needs the locked state. */
export async function prepareBatch(
  deps: Deps,
  batch: Batch,
  /** The thread's last stored episode, when the batch adds to a thread. */
  previousEpisode: ConversationLine[],
): Promise<PreparedBatch> {
  const batchStart = batch.base;
  const participants = batch.participants;
  const participantsByKey = new Map(
    participants.map((participant) => [nameKey(participant.name), participant]),
  );

  const chunks = await uniqueChunks(chunkTurns(batch.turns, chunkLimitsFor(batch.channel)));
  const episodeEmbeddings = await embedAll(
    deps.embedder,
    chunks.map(({ chunk }) => chunk.content),
  );

  const previousChunk = (index: number) => {
    const previous = chunks[index - 1];
    return previous === undefined ? previousEpisode : linesOf(previous.chunk, batchStart);
  };
  const extractions = await Promise.all(
    chunks.map(({ chunk }, index) =>
      deps.extractor.extract({
        channel: batch.channel,
        title: batch.title,
        participants: participants.map((participant) => participant.name),
        episode: linesOf(chunk, batchStart),
        previousEpisode: previousChunk(index),
      }),
    ),
  );

  const checked = extractions.flatMap((output, episodeIndex) => {
    const episode = chunks[episodeIndex];
    if (episode === undefined) return [];
    const { accepted } = checkExtraction(output.records, {
      chunk: episode.chunk,
      batchStart,
      personIdFor: (name) => (participantsByKey.has(nameKey(name)) ? nameKey(name) : undefined),
    });
    return accepted.map((record) => ({ record, episodeIndex }));
  });

  const embedTexts = checked.map(({ record }) =>
    buildEmbedText({
      content: record.extracted.content,
      entityNames: record.extracted.entities.map((entity) => entity.name),
      personNames: [record.assertedBy, record.heldBy].flatMap((key) => {
        const participant = key === null ? undefined : participantsByKey.get(key);
        return participant === undefined ? [] : [participant.name];
      }),
      date: record.validFrom,
    }),
  );
  const recordEmbeddings = await embedAll(deps.embedder, embedTexts);

  const entityList = uniqueEntities(checked.map(({ record }) => record));
  const entityEmbeddings = await embedAll(
    deps.embedder,
    entityList.map((entity) => entity.name),
  );

  return {
    participants,
    episodes: chunks.map(({ chunk, contentHash }, index) => ({
      chunk,
      contentHash,
      embedding: at(episodeEmbeddings, index),
    })),
    records: checked.map(({ record, episodeIndex }, index) => ({
      checked: record,
      episodeIndex,
      embedText: at(embedTexts, index),
      embedding: at(recordEmbeddings, index),
    })),
    entities: entityList.map((entity, index) => ({
      ...entity,
      embedding: at(entityEmbeddings, index),
    })),
  };
}

/**
 * Episodes are unique per (thread, content hash); a repeated chunk adds nothing, so it
 * is skipped. Messages with ids are hashed with them: "ok" today and "ok" tomorrow are
 * two messages, while a meeting's repeated chunk is the same words twice.
 */
async function uniqueChunks(chunks: EpisodeChunk[]) {
  const seen = new Set<string>();
  const unique: Array<{ chunk: EpisodeChunk; contentHash: string }> = [];
  for (const chunk of chunks) {
    const messageIds = chunk.turns.flatMap((turn) => turn.messageId ?? []);
    const contentHash = await sha256Hex(
      messageIds.length === 0 ? chunk.content : `${chunk.content}\n${messageIds.join(',')}`,
    );
    if (seen.has(contentHash)) continue;
    seen.add(contentHash);
    unique.push({ chunk, contentHash });
  }
  return unique;
}

/** One entry per name (case-insensitive); the first kind given wins. */
function uniqueEntities(
  records: readonly CheckedRecord[],
): Array<{ name: string; kind: EntityKind }> {
  const byKey = new Map<string, { name: string; kind: EntityKind }>();
  for (const record of records) {
    for (const entity of record.extracted.entities) {
      const key = nameKey(entity.name);
      if (!byKey.has(key)) byKey.set(key, { name: entity.name.trim(), kind: entity.kind });
    }
  }
  return [...byKey.values()];
}

/** Index into a list that embedAll guarantees has the same length. */
function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`missing item ${index}`);
  return value;
}
