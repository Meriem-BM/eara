import type { Scope } from '../../domain/conversation/people.ts';

// Writing to a teammate because someone asked Eara to.

export interface Teammate {
  personId: string;
  name: string;
  email: string;
}

export interface MessageToTeammate {
  to: string;
  text: string;
  /** The meeting it was asked in, named in the message. */
  meeting: string;
  /** The same key sends it once. */
  key: string;
}

/** Reaches the members of the asker's company, and nobody else. */
export interface TeammateMessages {
  members(scope: Scope): Promise<Teammate[]>;
  /** Hands it on to be delivered: in a private chat they linked, or else by email. */
  send(scope: Scope, message: MessageToTeammate): Promise<void>;
}
