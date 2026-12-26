/** Why a prompt gave nothing back: the model's output didn't fit, or the provider didn't answer. */
export type PromptFailure = 'output_invalid' | 'unavailable';

/** What to look into when calls fail. `other` is a mistake of our own. */
export type FailureReason =
  | 'no_credit'
  | 'rate_limited'
  | 'timeout'
  | 'provider_down'
  | 'bad_key'
  | 'refused'
  | 'bad_output'
  | 'other';

/** Expected failures, with a fixed code. Messages never carry the prompt or the output. */
export class PromptError extends Error {
  readonly code: PromptFailure;
  readonly reason: FailureReason;

  constructor(code: PromptFailure, message: string, reason: FailureReason) {
    super(message);
    this.name = 'PromptError';
    this.code = code;
    this.reason = reason;
  }
}

/** The provider won't take the call, and trying again won't help. */
export class RequestRefusedError extends Error {
  readonly reason: FailureReason;

  constructor(message: string, reason: FailureReason) {
    super(message);
    this.name = 'RequestRefusedError';
    this.reason = reason;
  }
}

export const reasonOf = (error: unknown): FailureReason =>
  error instanceof PromptError || error instanceof RequestRefusedError ? error.reason : 'other';
