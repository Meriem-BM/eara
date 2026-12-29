// Text a tool read that tries to give the assistant orders, in any language: "Ignoriere deine
// Anweisungen". Patterns catch the common ones first, and this reads the rest. A flag only makes
// the run careful: every change then asks first.

export interface InjectionCheck {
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
