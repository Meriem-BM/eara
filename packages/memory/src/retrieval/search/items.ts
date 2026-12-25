import type { Episode, MemoryRecord, RecordEdge, RetrievedItem } from '@eara/core';
import { capitalise, day } from '../../utils/text.ts';
import type { Retrieval } from './retrieve.ts';

// The text a model reads for each thing found.

/** Someone who can see a record can see where it was said, so no source means it was erased. */
const SOURCE_GONE = 'The conversation it came from has been erased.';

const LINK_WORDING: Record<RecordEdge['kind'], { from: string; to: string }> = {
  supersedes: { from: 'Replaces', to: 'Replaced by' },
  contradicts: { from: 'Contradicts', to: 'Contradicted by' },
  refines: { from: 'Adds detail to', to: 'Detailed by' },
  fulfills: { from: 'Fulfils', to: 'Fulfilled by' },
  depends_on: { from: 'Depends on', to: 'Needed by' },
  duplicates: { from: 'Duplicates', to: 'Duplicated by' },
  answers: { from: 'Answers', to: 'Answered by' },
};

export function buildItems(retrieval: Retrieval): RetrievedItem[] {
  const records = [...retrieval.ranked, ...retrieval.related];
  return [
    ...records.map((record) => ({
      id: record.id,
      type: 'record' as const,
      text: recordText(record, records, retrieval),
    })),
    ...retrieval.episodes.map((episode) => ({
      id: episode.id,
      type: 'episode' as const,
      text: episodeText(episode, retrieval),
    })),
  ];
}

function recordText(
  record: MemoryRecord,
  records: readonly MemoryRecord[],
  { sources, threads, people, edges }: Retrieval,
): string {
  const nameOf = (personId: string | null) =>
    personId === null ? undefined : people.get(personId)?.displayName;
  const source = sources.find(({ recordId }) => recordId === record.id);
  const title = source && threads.get(source.episode.threadId)?.title;
  const speaker = nameOf(record.assertedBy);
  const said = speaker === undefined ? 'Recorded' : `Said by ${speaker}`;

  const lines = [
    `${capitalise(record.kind)}: ${record.content}`,
    `${said} on ${day(record.validFrom)}${title ? ` in "${title}"` : ''}.`,
    record.kind === 'decision' || record.heldBy !== null
      ? `Held by: ${nameOf(record.heldBy) ?? 'the group'}.`
      : null,
    commitmentLine(record),
    replacedLine(record, records),
    ...linkLines(record.id, edges),
    source === undefined ? SOURCE_GONE : source.quote ? `Quote: "${source.quote}"` : null,
  ];
  return lines.filter((line) => line !== null).join('\n');
}

function commitmentLine({ commitmentState, attrs }: MemoryRecord): string | null {
  if (commitmentState === null) return null;
  return `Commitment: ${commitmentState}${attrs.dueDate ? `, due ${attrs.dueDate}` : ''}.`;
}

/**
 * Says a record was replaced only when the newer version was found too. The record itself also
 * has an end date, but that could tell the asker about a change they can't see.
 */
function replacedLine(
  { chainId, version }: MemoryRecord,
  records: readonly MemoryRecord[],
): string | null {
  const [next] = records
    .filter((other) => other.chainId === chainId && other.version > version)
    .sort((a, b) => a.version - b.version);
  return next === undefined
    ? null
    : `Earlier version: replaced on ${day(next.validFrom)} by ${next.id}.`;
}

function linkLines(recordId: string, edges: readonly RecordEdge[]): string[] {
  return edges.flatMap(({ kind, fromId, toId, resolved }) => {
    const wording = LINK_WORDING[kind];
    const open = kind === 'contradicts' && !resolved ? ' (not resolved)' : '';
    if (fromId === recordId) return [`${wording.from} ${toId}${open}.`];
    if (toId === recordId) return [`${wording.to} ${fromId}${open}.`];
    return [];
  });
}

function episodeText({ threadId, occurredAt, content }: Episode, { threads }: Retrieval): string {
  const title = threads.get(threadId)?.title;
  const from = title ? ` from "${title}"` : '';
  return `Transcript excerpt${from} on ${day(occurredAt)}:\n${content}`;
}
