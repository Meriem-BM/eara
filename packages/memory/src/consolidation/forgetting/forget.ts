import { EaraError, type MessageRef, type Scope } from '@eara/core';
import { embedAll } from '../../common/embedding.ts';
import { assertMember } from '../../common/members.ts';
import type { EditDeps } from '../../deps.ts';
import { assertAllowed, threadRefusal } from '../permission.ts';
import type { ForgetPreview, ForgetRequest, ForgetResult } from '../types/forgetting.ts';
import { assertFound, choose, conversationOf, isOutdated, seenVersions } from './choose.ts';
import { deleteThread } from './conversation.ts';
import { erase, planErasure } from './erasure.ts';

// Forgets what someone asks Eara to forget. The memory goes, and so do the words it came from,
// everywhere we kept them.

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
 * Forgets every version the asker can see and may change. One they can't see stays, and we don't
 * say so.
 * What is left of a conversation is embedded again. That is slow, so it's never done while locked:
 * the first try finds what to embed, and the next one saves.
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
