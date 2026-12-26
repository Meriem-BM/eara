import type { AssistantIdentity } from '@eara/core';
import type { AnswerInput } from '../../tools/run/finish.ts';
import type { Wording } from '../../wording/wording.ts';
import type { Finish } from '../machine.ts';
import { type CheckedReply, type Cite, checkCitations } from './citations.ts';
import type { Evidence } from './evidence.ts';

// Builds the final reply, depending on how the run ended.

const NO_ANSWER: AnswerInput = { answer: '', abstained: true, citations: [] };

interface ReplyRun {
  evidence: Evidence;
  assistant: AssistantIdentity;
  wording: Wording;
  /** Other people will read this, so we can't say "nobody has decided". */
  shared: boolean;
  cite: Cite;
}

/** Returns null when there is nothing to say. */
export async function replyFor(finish: Finish, run: ReplyRun): Promise<CheckedReply | null> {
  const { evidence, assistant, shared, cite } = run;
  const { reply: wording, approval } = run.wording;

  switch (finish.kind) {
    case 'answer':
      return checkCitations(evidence, finish.input, cite, { shared, wording });
    case 'out_of_budget':
      return checkCitations(evidence, NO_ANSWER, cite, { shared, wording });
    case 'reply':
      return uncited(finish.text);
    case 'clarify':
      return uncited(finish.question);
    case 'approve':
      return uncited(`${finish.description}\n\n${approval.ask}`);
    case 'declined':
      return uncited(approval.declined);
    case 'introduce':
      return uncited(wording.introduction(assistant.name, assistant.role, assistant.company));
    case 'escalate':
      return uncited(stoppedReply(wording, evidence.entries().length));
    case 'no_reply':
      return null;
  }
}

/** A reply with no facts from memory in it, so there is nothing to cite. */
const uncited = (answer: string): CheckedReply => ({
  answer,
  abstained: false,
  citations: [],
  rejected: 0,
  claims: [],
});

/**
 * What we tell the asker when the run has to stop. It never includes error details, because
 * they may name an internal service.
 */
const stoppedReply = ({ stopped, foundSoFar }: Wording['reply'], found: number): string =>
  found === 0 ? stopped : `${stopped} ${foundSoFar(found)}`;
