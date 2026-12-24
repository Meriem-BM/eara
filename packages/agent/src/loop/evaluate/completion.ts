import type { AnswerInput } from '../../tools/run/finish.ts';
import type { CheckedReply } from '../answer/citations.ts';
import type { Goal, Part } from './goal.ts';

// Checks whether an answer covers everything that was asked. This only reports what is
// missing. The loop decides what to do about it.

export interface Completion {
  /** Parts the answer doesn't mention. */
  unaccounted: Part[];
  /** Parts it couldn't do, and why. These make the answer partial. */
  blocked: { part: Part; note: string | null }[];
  /** Claims without a valid citation. */
  unsupported: string[];
}

/** Each part must be done or explained, and each claim needs a valid citation. */
export function assessCompletion(
  goal: Goal | null,
  input: AnswerInput,
  reply: CheckedReply,
): Completion {
  const completion: Completion = { unaccounted: [], blocked: [], unsupported: [] };
  // "I don't know" covers the whole request, so nothing is missing.
  if (input.abstained) return completion;

  const reported = new Map(input.parts?.map((part) => [part.id, part]));
  for (const part of goal?.parts ?? []) {
    const report = reported.get(part.id);
    if (report === undefined) completion.unaccounted.push(part);
    if (report?.status === 'blocked') {
      completion.blocked.push({ part, note: report.note ?? null });
    }
  }

  for (const { claim, supported } of reply.claims) {
    if (!supported) completion.unsupported.push(claim);
  }
  return completion;
}

/** The model can fix these by covering a part, or by citing or dropping a claim. */
export const needsRepair = ({ unaccounted, unsupported }: Completion): boolean =>
  unaccounted.length > 0 || unsupported.length > 0;

/** True when anything is missing, so the answer is only partial. */
export const fallsShort = (completion: Completion): boolean =>
  needsRepair(completion) || completion.blocked.length > 0;

/** Tells the model what to fix. */
export function repairMessage({ unaccounted, unsupported }: Completion): string {
  const lines = ['Not finished, answer again.'];
  if (unaccounted.length > 0) {
    const parts = quoted(unaccounted.map(({ text }) => text));
    lines.push(`Say for each part whether it is done or blocked, and why: ${parts}.`);
  }
  if (unsupported.length > 0) {
    const claims = quoted(unsupported);
    lines.push(
      `These claims have no citation that checks out; cite them or leave them out: ${claims}.`,
    );
  }
  return lines.join(' ');
}

const quoted = (texts: readonly string[]) => texts.map((text) => `"${text}"`).join(', ');
