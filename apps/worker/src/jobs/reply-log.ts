import type { AgentLog, Answer, Scope } from '@eara/core';

/** What a channel calls once a reply is out: an agent answer's run learns its message. */
export type ReplySent = (scope: Scope, answer: Answer, ref: string | null) => Promise<void>;

export const recordReplies =
  (log: AgentLog): ReplySent =>
  async (scope, answer, ref) => {
    if (answer.runId === undefined || ref === null) return;
    await log.recordReply(scope, answer.runId, ref);
  };
