import type { AssistantIdentity, Citation, Receipt } from '@eara/core';
import { introduction } from '../../tools/run/finish.ts';
import type { Finish } from '../machine.ts';
import { escalationReply } from '../recover/escalate.ts';
import { type CheckedReply, checkReply } from './citations.ts';
import type { Ledger } from './ledger.ts';

/**
 * What goes out once the run finishes: its answer with the citations that survived the
 * check, its own words, the fixed introduction, or nothing at all (null). Out of steps,
 * it abstains.
 */
export async function replyFor(
  finish: Finish,
  run: {
    ledger: Ledger;
    assistant: AssistantIdentity;
    /** Others read along, so "nobody has decided" may not be true for them. */
    shared: boolean;
    cite: (cited: { receipt: Receipt; quote: string }[]) => Promise<Citation[]>;
  },
): Promise<CheckedReply | null> {
  if (finish.kind === 'no_reply') return null;
  if (finish.kind === 'introduce') {
    return {
      answer: introduction(run.assistant),
      abstained: false,
      citations: [],
      rejected: 0,
      claims: [],
    };
  }
  if (finish.kind === 'escalate') {
    const answer = escalationReply(run.ledger.entries().length);
    return { answer, abstained: false, citations: [], rejected: 0, claims: [] };
  }
  if (finish.kind === 'declined') {
    return { answer: "Okay, I won't.", abstained: false, citations: [], rejected: 0, claims: [] };
  }
  if (finish.kind === 'approve') {
    const answer = `${finish.description}\n\nShall I go ahead? Reply yes or no.`;
    return { answer, abstained: false, citations: [], rejected: 0, claims: [] };
  }
  if (finish.kind === 'clarify') {
    return { answer: finish.question, abstained: false, citations: [], rejected: 0, claims: [] };
  }
  if (finish.kind === 'reply') {
    return { answer: finish.text, abstained: false, citations: [], rejected: 0, claims: [] };
  }
  return checkReply(
    run.ledger,
    finish.kind === 'answer' ? finish.input : { answer: '', abstained: true, citations: [] },
    run.cite,
    { shared: run.shared },
  );
}
