/** The time, from outside: tests fix it, so every run is deterministic. */
export interface Clock {
  now(): Date;
}

/** New ids, from outside, for the same reason. */
export interface Ids {
  uuid(): string;
}
