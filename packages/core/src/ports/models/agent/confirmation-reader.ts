// A short reply to something the assistant asked, read in any language: a yes or no to a
// change it proposed ("sí", "ja", "はい"), or a request to go on with a run that stopped
// ("réessaie", "nochmal"). Code reads the plain ones first, and this reads the rest.

/** What the reply means. `other` for anything else, or anything with a condition. */
export type Confirmation = 'yes' | 'no' | 'try_again' | 'other';

export interface ConfirmationInput {
  /** The reply as the asker wrote it: a few words. */
  reply: string;
  /** A yes or no to a proposed change, or "go on" after a run stopped. */
  expecting: 'decision' | 'go_on';
}

export interface ConfirmationReader {
  readonly version: string;
  /**
   * `other` when unsure: a missed yes is asked again, a false yes changes something.
   * `onCost` is told what the call cost, when its price is known, even if it then fails.
   */
  read(input: ConfirmationInput, onCost?: (costUsd: number) => void): Promise<Confirmation>;
}
