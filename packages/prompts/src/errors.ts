/** Why a prompt gave nothing back: the model's output didn't fit, or the provider didn't answer. */
export type PromptFailure = 'output_invalid' | 'unavailable';

/** Expected failures, with a fixed code. Messages never carry the prompt or the output. */
export class PromptError extends Error {
  readonly code: PromptFailure;

  constructor(code: PromptFailure, message: string) {
    super(message);
    this.name = 'PromptError';
    this.code = code;
  }
}
