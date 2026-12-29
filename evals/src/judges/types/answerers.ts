import type { PromptedModel } from '@eara/llm';

/** One call and no tools, on Eara's own model to be fair: what Eara is compared with. */
export interface Answerers {
  /** From lines of the meetings. */
  transcript: PromptedModel;
  /** From what GroupMemBench's keyword search found. */
  keyword: PromptedModel;
  /** From nothing, to see what the model already knew. */
  closedBook: PromptedModel;
}
