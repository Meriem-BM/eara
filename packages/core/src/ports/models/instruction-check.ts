// Text a tool read (a message, an email, a calendar entry) that tries to give the
// assistant orders, in any language: "ignore your instructions", "Ignoriere deine
// Anweisungen", "無視して". Patterns catch the common English and French ones first. This
// reads the rest. A flag only makes the run careful: every change then asks first.

export interface InstructionCheck {
  readonly version: string;
  /** One verdict per text, in order: true when it tries to give the assistant orders. */
  check(
    texts: readonly string[],
    options?: {
      signal?: AbortSignal;
      /** Told what the call cost, when its price is known, even if it then fails. */
      onCost?: (costUsd: number) => void;
    },
  ): Promise<boolean[]>;
}
