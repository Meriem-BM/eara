import type { FollowUpDraft, FollowUpInput } from '@eara/core';
import { problemsIn, unsaidFacts } from './check.ts';
import type { FollowUpModels } from './types/follow-up.ts';

// Gets one good draft from the models: written, checked in code, then read by its recipient.

/** The first drafts, and one more time with what was wrong with them. */
const TRIES = 2;

export type Drafted =
  /** `missing` is what the sender has to add before it goes. */
  | { kind: 'draft'; text: string; missing: string | null }
  /** The best follow-up is none. */
  | { kind: 'none'; why: string | null }
  /** Nothing good enough came out, and what the sender could add, when we know. */
  | { kind: 'unsure'; missing: string | null };

export async function draftFollowUp(
  { writer, chooser }: FollowUpModels,
  input: Omit<FollowUpInput, 'problems'>,
  onCost?: (costUsd: number) => void,
): Promise<Drafted> {
  const { call, sender, askerWords, previous } = input;
  // The last draft was checked too, so what the sender added to it still counts.
  const asking = { sender, askerWords: [...askerWords, ...(previous === null ? [] : [previous])] };
  /** What a model says to the sender may not make up facts either. */
  const ifSaid = (text: string | null) =>
    !text?.trim() || unsaidFacts(text, call, asking).length > 0 ? null : text;

  let problems: string[] = [];
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const plan = await writer.write({ ...input, problems }, onCost);
    if (!plan.worthSending) return { kind: 'none', why: ifSaid(plan.reason) };

    const checked = plan.drafts.map((draft: FollowUpDraft) => ({
      text: draft.text.trim(),
      problems: problemsIn(draft, call, asking),
    }));
    const drafts = checked.filter((draft) => draft.problems.length === 0).map(({ text }) => text);
    if (drafts.length > 0) {
      const { best, missing } = await chooser.choose({ call, sender, askerWords, drafts }, onCost);
      const text = best === null ? undefined : drafts[best];
      return text === undefined
        ? { kind: 'unsure', missing: ifSaid(missing) }
        : { kind: 'draft', text, missing: ifSaid(missing) };
    }
    problems = [...new Set(checked.flatMap((draft) => draft.problems))];
  }
  return { kind: 'unsure', missing: null };
}
