import type { AnswerInput } from '../../tools/run/finish.ts';
import type { CheckedReply } from '../answer/citations.ts';
import type { Goal, Part } from './goal.ts';

// Whether an answer does what was asked: each declared part done, or explained as
// blocked, and each claim backed by a citation that checked out. Pure: the driver
// decides what to do about it (send it back once, or send it out as partial).

export interface Completion {
  /** Declared parts the answer says nothing about. */
  unaccounted: Part[];
  /** Parts it couldn't do, with why. Accounted for, but the answer is partial. */
  blocked: { part: Part; note: string | null }[];
  /** Claims no surviving citation supports. */
  unsupported: string[];
}

export function assessCompletion(
  goal: Goal | null,
  input: AnswerInput,
  reply: CheckedReply,
): Completion {
  // "Nothing found" answers the whole request: no part is owed.
  if (input.abstained) return { unaccounted: [], blocked: [], unsupported: [] };
  const statuses = new Map((input.parts ?? []).map((part) => [part.id, part]));
  const parts = goal?.parts ?? [];
  return {
    unaccounted: parts.filter((part) => !statuses.has(part.id)),
    blocked: parts.flatMap((part) => {
      const status = statuses.get(part.id);
      return status?.status === 'blocked' ? [{ part, note: status.note ?? null }] : [];
    }),
    unsupported: reply.claims.filter((claim) => !claim.supported).map((claim) => claim.claim),
  };
}

/** Something the model can fix: a part it left out, or a claim it can cite or drop. */
export const needsRepair = (completion: Completion): boolean =>
  completion.unaccounted.length > 0 || completion.unsupported.length > 0;

/** Falls short of what was asked, in any way: what goes out is partial. */
export const fallsShort = (completion: Completion): boolean =>
  needsRepair(completion) || completion.blocked.length > 0;

/** What the model is told when its answer goes back. */
export function repairMessage(completion: Completion): string {
  const quoted = (texts: readonly string[]) => texts.map((text) => `"${text}"`).join(', ');
  const lines = ['Not finished, answer again.'];
  if (completion.unaccounted.length > 0) {
    const parts = quoted(completion.unaccounted.map((part) => part.text));
    lines.push(`Say for each part whether it is done or blocked, and why: ${parts}.`);
  }
  if (completion.unsupported.length > 0) {
    const claims = quoted(completion.unsupported);
    lines.push(
      `These claims have no citation that checks out; cite them or leave them out: ${claims}.`,
    );
  }
  return lines.join(' ');
}
