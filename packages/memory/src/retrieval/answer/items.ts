import type { Episode, MemoryRecord, RecordEdge, RetrievedItem } from '@eara/core';
import type { Retrieval } from '../search/retrieve.ts';

/**
 * The text each retrieved item is shown to the answerer as. Built only from what
 * the asker can see: never valid_to (a version the asker can't see may have set
 * it), so "replaced" is said only when the replacing version is itself retrieved.
 */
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
  retrieval: Retrieval,
): string {
  const name = (personId: string | null) =>
    personId === null ? null : (retrieval.people.get(personId)?.displayName ?? null);
  const source = retrieval.sources.find((s) => s.recordId === record.id);
  const title = source && retrieval.threads.get(source.episode.threadId)?.title;
  const speaker = name(record.assertedBy);

  const said = [
    speaker === null ? 'Recorded' : `Said by ${speaker}`,
    `on ${day(record.validFrom)}`,
    title ? `in "${title}"` : null,
  ].filter((part) => part !== null);

  const lines = [
    `${capitalise(record.kind)}: ${record.content}`,
    `${said.join(' ')}.`,
    record.kind === 'decision' || record.heldBy !== null
      ? `Held by: ${name(record.heldBy) ?? 'the group'}.`
      : null,
    record.commitmentState === null
      ? null
      : `Commitment: ${record.commitmentState}${record.attrs.dueDate ? `, due ${record.attrs.dueDate}` : ''}.`,
    replacedBy(record, records),
    ...linkLines(record.id, retrieval.edges),
    source?.quote ? `Quote: "${source.quote}"` : null,
  ];
  return lines.filter((line) => line !== null).join('\n');
}

function replacedBy(record: MemoryRecord, records: readonly MemoryRecord[]): string | null {
  const next = records
    .filter((other) => other.chainId === record.chainId && other.version > record.version)
    .sort((a, b) => a.version - b.version)[0];
  return next === undefined
    ? null
    : `Earlier version: replaced on ${day(next.validFrom)} by ${next.id}.`;
}

const LINK_WORDING: Record<RecordEdge['kind'], { from: string; to: string }> = {
  supersedes: { from: 'Replaces', to: 'Replaced by' },
  contradicts: { from: 'Contradicts', to: 'Contradicted by' },
  refines: { from: 'Adds detail to', to: 'Detailed by' },
  fulfills: { from: 'Fulfils', to: 'Fulfilled by' },
  depends_on: { from: 'Depends on', to: 'Needed by' },
  duplicates: { from: 'Duplicates', to: 'Duplicated by' },
  answers: { from: 'Answers', to: 'Answered by' },
};

function linkLines(recordId: string, edges: readonly RecordEdge[]): string[] {
  return edges.flatMap((edge) => {
    const unresolved = edge.kind === 'contradicts' && !edge.resolved ? ' (not resolved)' : '';
    if (edge.fromId === recordId)
      return [`${LINK_WORDING[edge.kind].from} ${edge.toId}${unresolved}.`];
    if (edge.toId === recordId)
      return [`${LINK_WORDING[edge.kind].to} ${edge.fromId}${unresolved}.`];
    return [];
  });
}

function episodeText(episode: Episode, retrieval: Retrieval): string {
  const title = retrieval.threads.get(episode.threadId)?.title;
  return [
    `Transcript excerpt${title ? ` from "${title}"` : ''} on ${day(episode.occurredAt)}:`,
    episode.content,
  ].join('\n');
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
