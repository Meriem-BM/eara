// In a live meeting: a line the name matcher missed ("Dira, can you…") may still be
// said to Eara. Speech to text misspells unusual names, Eara's own most of all.

export interface AddressCheckInput {
  /** The lines just before, oldest first: context only. */
  recent: readonly string[];
  /** The line to judge. */
  line: string;
}

export interface AddressChecker {
  readonly version: string;
  /** False when unsure: a missed address costs a repeat, a false one talks over people. */
  check(input: AddressCheckInput): Promise<boolean>;
}
