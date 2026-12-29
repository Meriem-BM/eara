import type { AgentRequest, InjectionCheck, SensitiveKind } from '@eara/core';

export interface CheckedInput {
  text: string;
  /** The kinds of secret removed from the text. */
  kinds: SensitiveKind[];
  /** The text looks like an order. */
  flagged: boolean;
}

export interface CheckedRequest {
  request: AgentRequest;
  /** Secrets in the asker's own message. We tell them about these. */
  removed: SensitiveKind[];
  /** How many secrets were in other people's messages. We never mention these. */
  hidden: number;
  flagged: number;
}

export interface InstructionScreen {
  /** Null when the check isn't set up. Then only the patterns are used. */
  check: InjectionCheck | null;
  signal: AbortSignal;
  /** Time left before we must start writing the answer. */
  timeLeftMs: () => number;
}

/** What the checks found, as kinds and numbers. Never the text itself. */
export interface RunChecks {
  /** Secrets removed from the asker's message that we haven't told them about yet. */
  removed: SensitiveKind[];
  /** All secrets removed, wherever they came from. */
  hidden: number;
  /** Items that look like an order. If there are any, every change needs a yes. */
  flagged: number;
  /** Items we couldn't check. They are treated like flagged ones. */
  unchecked: number;
}
