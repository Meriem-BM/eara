// An email to Eara's address is always remembered. It's answered only when its new
// text asks the assistant something. Otherwise the assistant stays out of the thread.

export interface EmailReplyInput {
  /** The name the assistant goes by in this workspace. */
  assistantName: string;
  subject: string | null;
  /** The new text only: the quoted history is already stripped. */
  text: string;
}

export interface EmailReplyChecker {
  readonly version: string;
  /** False when unsure: a missed question costs a re-ask, a false reply mails a whole thread. */
  needsReply(input: EmailReplyInput): Promise<boolean>;
}
