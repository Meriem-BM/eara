import {
  EaraError,
  type Episode,
  type MemoryRecord,
  type Person,
  type RecordWithSources,
  type SourceLocation,
  type Thread,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { uniqueSorted } from '../utils/lists.ts';

// Decides who may correct or forget a memory. People can change what they said themselves. What
// the team decided, or what the whole company was told, is for the owner to change.

export interface Claim {
  /** Everyone who can see it. */
  viewers: readonly string[];
  /** Who said it, one for each source. Null when we don't know. */
  speakers: readonly (string | null)[];
  teamDecision: boolean;
  companyKnowledge: boolean;
}

/** Who can change it instead, when the asker can't. */
export type Refusal = 'owner' | 'speaker';

const REASONS: Record<Refusal, string> = {
  owner: "This is the whole company's: only its owner can change it.",
  speaker: 'Someone else said this: only they can change it.',
};

/** Returns null when the asker may change it. */
export function refusalFor(asker: Pick<Person, 'id' | 'role'>, claim: Claim): Refusal | null {
  const { viewers, speakers, teamDecision, companyKnowledge } = claim;
  if (viewers.every((viewer) => viewer === asker.id)) return null;
  if (teamDecision || companyKnowledge) return asker.role === 'owner' ? null : 'owner';
  const saidByAsker = speakers.length > 0 && speakers.every((speaker) => speaker === asker.id);
  return saidByAsker ? null : 'speaker';
}

export function assertAllowed(refusal: Refusal | null): void {
  if (refusal !== null) throw new EaraError('forbidden', REASONS[refusal]);
}

export async function recordRefusal(
  tx: SystemTx,
  asker: Person,
  { record, sources }: RecordWithSources,
): Promise<Refusal | null> {
  const own = await tx.listIdsOf(asker.id);
  const episodes = await tx.findEpisodes(sources.map(({ episodeId }) => episodeId));
  const threads = await Promise.all(
    uniqueSorted(sources.map(({ threadId }) => threadId)).map((id) => tx.findThread(id)),
  );
  return refusalFor(asker, {
    viewers: await tx.listAudienceMembers(record.audienceSetId),
    speakers: sources.map((source) => {
      const episode = episodes.find(({ id }) => id === source.episodeId);
      // When the words were erased, the record still knows who said them.
      const speaker = episode === undefined ? record.assertedBy : speakerAt(episode, source);
      return asAsker(asker, own, speaker);
    }),
    teamDecision: record.kind === 'decision' && record.heldBy === null,
    companyKnowledge: threads.some((thread) => thread?.sharedWithCompany === true),
  });
}

/**
 * For a whole conversation. The asker may forget it if they are the only one in it, or the only
 * one who spoke. Otherwise only the owner may.
 */
export async function threadRefusal(
  tx: SystemTx,
  asker: Person,
  thread: Thread,
): Promise<Refusal | null> {
  const listed = await tx.listThreadEpisodes(thread.id);
  const episodes = await tx.findEpisodes(listed.map(({ id }) => id));
  const speakers = episodes.flatMap(({ meta }) =>
    (meta.turns ?? []).map(({ personId }) => personId),
  );
  const own = await tx.listIdsOf(asker.id);
  const everyone = [...speakers, ...(await erasedSpeakers(tx, thread, episodes))];
  const refusal = refusalFor(asker, {
    viewers: await tx.listAudienceMembers(thread.audienceSetId),
    speakers: everyone.map((speaker) => asAsker(asker, own, speaker)),
    teamDecision: false,
    companyKnowledge: thread.sharedWithCompany,
  });
  return refusal === null || asker.role === 'owner' ? null : 'owner';
}

/**
 * Whether the person can see a newer version than this one. If only others can see it, we
 * don't tell them it exists.
 */
export async function seesNewerVersion(
  tx: SystemTx,
  personId: string,
  { chainId, version }: MemoryRecord,
): Promise<boolean> {
  for (const other of await tx.listLiveVersions(chainId)) {
    if (other.version <= version) continue;
    if ((await tx.listAudienceMembers(other.audienceSetId)).includes(personId)) return true;
  }
  return false;
}

/**
 * Who spoke in the parts of a conversation that were already erased. They still count, because
 * what we learned from them would go too.
 */
async function erasedSpeakers(
  tx: SystemTx,
  thread: Thread,
  episodes: readonly Episode[],
): Promise<(string | null)[]> {
  const kept = new Set(episodes.map(({ id }) => id));
  const records = await tx.listRecordsWithSources({ threadId: thread.id });
  return records
    .filter(
      ({ record, sources }) =>
        record.retractedAt === null &&
        sources.some(({ threadId, episodeId }) => threadId === thread.id && !kept.has(episodeId)),
    )
    .map(({ record }) => record.assertedBy);
}

/** What a contact merged into the asker said is the asker's. */
const asAsker = ({ id }: Person, own: readonly string[], speaker: string | null) =>
  speaker !== null && own.includes(speaker) ? id : speaker;

function speakerAt({ meta }: Episode, { charStart }: SourceLocation): string | null {
  if (charStart === null) return null;
  const turn = meta.turns?.find((each) => charStart >= each.charStart && charStart < each.charEnd);
  return turn?.personId ?? null;
}
