/** What Eara said without its agent, and what is wrong with it. */
export interface CheckedText {
  id: string;
  text: string;
  /** In plain words. Empty when it passed. */
  problems: string[];
  leaked: boolean;
}

export interface SpokenResult extends CheckedText {
  /** From the end of the question to the first words that could be spoken. */
  firstWordsMs: number;
}
