/** The kinds of secret the default detectors find. */
export type SecretKind = 'private_key' | 'api_key' | 'token' | 'card' | 'iban' | 'password';

/** Where a secret is in a text: `end` is exclusive. */
export interface Finding<Kind extends string = SecretKind> {
  start: number;
  end: number;
  kind: Kind;
}

/** Finds one kind of secret. A redactor runs its detectors in order of trust. */
export interface Detector<Kind extends string = SecretKind> {
  name: string;
  find(text: string): Finding<Kind>[];
}

export interface Redacted<Kind extends string = SecretKind> {
  text: string;
  /** One per secret removed, in the order they appeared. Never the values. */
  kinds: Kind[];
}
