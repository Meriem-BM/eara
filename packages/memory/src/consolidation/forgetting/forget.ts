import {
  EaraError,
  type MemoryRecord,
  type MessageRef,
  type Person,
  type RecordWithSources,
  type Scope,
  type Thread,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { embedAll } from '../../common/embedding.ts';
import { assertMember } from '../../common/members.ts';
import type { EditDeps } from '../../deps.ts';
import { assertAllowed, recordRefusal, seesNewerVersion, threadRefusal } from '../permission.ts';
import { deleteThread, isWhole } from './conversation.ts';
import { type Chosen, erase, isPrivate, planErasure } from './erasure.ts';
import { messagesWith } from './masking.ts';

// Forgets what someone asks Eara to forget. The memory goes, and so do the words it came from,
// everywhere we kept them.

export type ForgetRequest =
  | {
      kind: 'memories';
      recordIds: readonly string[];
      /** Words from the asker's own private messages, whether we have read them yet or not. */
      words: readonly string[];
      /** The messages that asked for this. They repeat the words, so they are erased too. */
      askedWith?: readonly string[];
    }
  /** The whole meeting or email thread that this record or excerpt came from. */
  | { kind: 'conversation'; itemId: string };

/** What would be forgotten, shown to the asker before they say yes. */
export type ForgetPreview =
  | { kind: 'memories'; texts: string[] }
  | { kind: 'conversation'; title: string | null; startedAt: Date | null };

export interface ForgetResult {
  /** They can still see an earlier version that they aren't allowed to forget. */
  stillKnown: boolean;
}

/** The records the asker asked about, as far as they can see them. */
interface Seen {
  asked: MemoryRecord[];
  /** Every version of those, oldest first. */
  versions: MemoryRecord[];
}

/** How many times we try again when the conversation changes while we work. */
const TRIES = 3;

export async function previewForget(
  deps: EditDeps,
  scope: Scope,
  request: ForgetRequest,
): Promise<ForgetPreview> {
  const asker = await assertMember(deps, scope);
  if (request.kind === 'conversation') {
    const thread = await conversationOf(deps, scope, request.itemId);
    await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) =>
      assertAllowed(await threadRefusal(tx, asker, thread)),
    );
    return { kind: 'conversation', title: thread.title, startedAt: thread.startedAt };
  }

  const seen = await seenVersions(deps, scope, request.recordIds);
  const chosen = await deps.systemStore.withSystemScope(scope.workspaceId, (tx) =>
    choose(tx, asker, seen, request.words),
  );
  assertFound(chosen);
  return {
    kind: 'memories',
    texts: [
      ...seen.asked.map(({ content }) => content),
      ...chosen.waiting.map(({ payload }) => payload.message.text),
      ...chosen.messages.flatMap(({ episode, spans }) =>
        spans.map(({ start, end }) => episode.content.slice(start, end)),
      ),
    ],
  };
}

/**
 * Forgets every version the asker can see and may change. A version they can't see stays, and we
 * don't tell them about it.
 *
 * What is left of a conversation has to be embedded again. That is slow, so we never do it while
 * the workspace is locked. The first try finds what to embed, and the next one saves.
 */
export async function forget(
  deps: EditDeps,
  scope: Scope,
  request: ForgetRequest,
): Promise<ForgetResult> {
  if (request.kind === 'conversation') {
    const { id } = await conversationOf(deps, scope, request.itemId);
    await deleteThread(deps, scope, id);
    return { stillKnown: false };
  }

  const asker = await assertMember(deps, scope);
  const { recordIds, words, askedWith = [] } = request;
  const embedded = new Map<string, Float32Array>();
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const seen = await seenVersions(deps, scope, recordIds);
    const outcome = await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
      await tx.lockWorkspaceForWrite();
      // Someone may have corrected it since we looked, so look again.
      if (await isOutdated(tx, asker, seen)) return { missing: [] };

      const chosen = await choose(tx, asker, seen, words);
      if (askedWith.length === 0) assertFound(chosen);
      const erasure = await planErasure(tx, chosen, askedWith);
      const missing = erasure.rewrites
        .map(({ content }) => content)
        .filter((content) => !embedded.has(content));
      if (missing.length > 0) return { missing };

      await erase(tx, deps, asker, erasure, embedded);
      return { stillKnown: chosen.records.length < seen.versions.length };
    });
    if (outcome.missing === undefined) return outcome;

    const vectors = await embedAll(deps.embedder, outcome.missing);
    vectors.forEach((vector, index) => {
      const content = outcome.missing[index];
      if (content !== undefined) embedded.set(content, vector);
    });
  }
  throw new EaraError('conflict', 'This conversation keeps changing: try again in a moment.');
}

/** Drops the message that asked for a change, so it doesn't become a memory itself. */
export function dropMessage(deps: EditDeps, scope: Scope, message: MessageRef): Promise<void> {
  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    const waiting = await tx.findWaiting(scope.personId, message.channel, message.externalId);
    if (waiting !== null) await tx.dropBuffered([waiting.id], deps.clock.now());
  });
}

async function conversationOf(deps: EditDeps, scope: Scope, itemId: string): Promise<Thread> {
  const thread = await deps.scopedStore.withScope(scope, async (tx) => {
    const [source] = await tx.listRecordSources([itemId]);
    const episode = source?.episode ?? (await tx.getEpisodes([itemId]))[0];
    return episode === undefined ? null : tx.findVisibleThread(episode.threadId);
  });
  if (thread === null) throw new EaraError('not_found', 'conversation not found');
  if (!isWhole(thread.channel)) {
    throw new EaraError(
      'invalid_input',
      'A chat goes on, so it is not forgotten whole: forget the memories or messages they mean.',
    );
  }
  return thread;
}

function seenVersions(deps: EditDeps, scope: Scope, recordIds: readonly string[]): Promise<Seen> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const asked = await tx.getRecords(recordIds, null);
    if (asked.length < new Set(recordIds).size) {
      throw new EaraError('not_found', 'record not found');
    }
    const chainIds = [...new Set(asked.map(({ chainId }) => chainId))];
    return { asked, versions: await tx.listChainVersions(chainIds, null) };
  });
}

/** Whether the asker can see a newer version of any of these by now. */
async function isOutdated(tx: SystemTx, asker: Person, { versions }: Seen): Promise<boolean> {
  const newest = new Map(versions.map((version) => [version.chainId, version]));
  for (const version of newest.values()) {
    if (await seesNewerVersion(tx, asker.id, version)) return true;
  }
  return false;
}

/** Finds what the asker may forget. Refuses if they asked for a record they may not change. */
async function choose(
  tx: SystemTx,
  asker: Person,
  seen: Seen,
  words: readonly string[],
): Promise<Chosen> {
  const asked = new Set(seen.asked.map(({ id }) => id));
  const recordIds = seen.versions.map(({ id }) => id);
  const records: RecordWithSources[] = [];
  for (const found of await tx.listRecordsWithSources({ recordIds })) {
    const refusal = await recordRefusal(tx, asker, found);
    // Another version may belong to someone else. That one stays, and it isn't an error.
    if (asked.has(found.record.id)) assertAllowed(refusal);
    if (refusal === null) records.push(found);
  }

  const waiting = (await tx.listWaiting(asker.id))
    .filter(isPrivate)
    .filter(({ payload }) => words.some((said) => payload.message.text.includes(said)));

  const own = await tx.listIdsOf(asker.id);
  const messages: Chosen['messages'] = [];
  for (const said of words) {
    for (const episode of await tx.findEpisodesOnlySeenBy(asker.id, said)) {
      const spans = messagesWith(episode, own, said);
      if (spans.length > 0) messages.push({ episode, spans });
    }
  }
  return { records, waiting, messages };
}

function assertFound({ records, waiting, messages }: Chosen): void {
  if (records.length + waiting.length + messages.length === 0) {
    throw new EaraError('not_found', 'No message of theirs holds those words.');
  }
}
