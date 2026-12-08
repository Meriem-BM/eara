export interface Clock {
  now(): Date;
}

export interface Ids {
  uuid(): string;
}
