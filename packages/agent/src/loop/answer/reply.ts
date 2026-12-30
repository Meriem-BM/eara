import type { AssistantIdentity } from '@eara/core';
import type { AnswerInput } from '../../tools/run/finish.ts';
import type { Wording } from '../../wording/wording.ts';
import type { Finish } from '../machine.ts';
import type { CheckedReply, Cite, Evidence } from '../types/answer.ts';
import { checkCitations } from './citations.ts';

// Builds the final reply, depending on how the run ended.

const NO_ANSWER: AnswerInput = { answer: '', abstained: true, citations: [] };

interface ReplyRun {
  evidence: Evidence;
  assistant: AssistantIdentity;
  wording: Wording;
  cite: Cite;
  followUp(who: string | null): Promise<string>;
}

export async function replyFor(finish: Finish, run: ReplyRun): Promise<CheckedReply> {
  const { evidence, assistant, cite } = run;
  const { reply: wording, approval } = run.wording;

  switch (finish.kind) {
    case 'answer':
      return checkCitations(evidence, finish.input, cite, wording);
    case 'out_of_budget':
      return checkCitations(evidence, NO_ANSWER, cite, wording);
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
    case 'follow_up':
      return uncited(await run.followUp(finish.who));
    case 'escalate':
      return uncited(stoppedReply(wording, evidence.entries().length));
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
