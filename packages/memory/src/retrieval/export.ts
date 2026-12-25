import type { Episode, ExportedWords, PersonalExport, Scope, Thread } from '@eara/core';
import { speechOf, threadsOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

/**
 * A person's own data: what nobody else at the company sees, and what they said to others. It
 * doesn't check that they are a member, because someone just removed gets theirs too.
 */
export function personalExport(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
): Promise<PersonalExport> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const { records, episodes } = await tx.listOnlyMine();
    const shared = await tx.listSharedEpisodesISpokeIn();
    const own = await tx.listOwnIds();
    const current = new Set(
      await tx.filterCurrent(
        records.map((record) => record.id),
        null,
      ),
    );
    const threads = await threadsOf(tx, [...episodes, ...shared]);

    return {
      remembered: records.map((record) => ({
        kind: record.kind,
        content: record.content,
        since: record.validFrom,
        current: current.has(record.id),
      })),
      conversations: episodes.map((episode) => words(episode, threads, episode.content)),
      saidToOthers: shared.map((episode) => words(episode, threads, spokenBy(episode, own))),
    };
  });
}

const words = (
  episode: Episode,
  threads: ReadonlyMap<string, Thread>,
  text: string,
): ExportedWords => ({
  title: threads.get(episode.threadId)?.title ?? null,
  channel: episode.channel,
  at: episode.occurredAt,
  text,
});

const spokenBy = ({ content, meta }: Episode, personIds: readonly string[]): string =>
  (meta.turns ?? [])
    .filter(({ personId }) => personId !== null && personIds.includes(personId))
    .map((turn) => {
      const { start, end } = speechOf(turn);
      return content.slice(start, end);
    })
    .join('\n');
