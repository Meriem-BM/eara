import type { IdentityKind, Person } from '../../../domain/conversation/people.ts';

// The people of a workspace: members, and contacts who can't sign in.

/** A person found for an identity or display-name lookup, with the value that matched. */
export interface PersonMatch {
  value: string;
  person: Person;
}

export interface NewIdentity {
  kind: IdentityKind;
  /** Normalised: lowercased email, trimmed lowercased name. */
  value: string;
  /** Below 1 = auto-matched, needs confirmation. */
  confidence: number;
}

export interface NewContact {
  id: string;
  displayName: string;
  identities: readonly NewIdentity[];
  createdAt: Date;
}

export interface NewPersonIdentity extends NewIdentity {
  personId: string;
}

export interface PeopleWriting {
  /**
   * Exact match on normalised identity values (e.g. lowercased emails). A duplicate's gives
   * the real person.
   */
  findPeopleByIdentity(kind: IdentityKind, values: readonly string[]): Promise<PersonMatch[]>;

  /** Case-insensitive exact match on display names. A duplicate's gives the real person. */
  findPeopleByDisplayName(names: readonly string[]): Promise<PersonMatch[]>;

  createContact(contact: NewContact): Promise<Person>;

  /**
   * Adds a handle to a person. A contact holding it hands it over. A member holding it
   * keeps it, and nothing changes.
   */
  addIdentity(identity: NewPersonIdentity): Promise<void>;

  /** The handles of one kind a person holds, e.g. their Telegram ids. */
  findHandles(personId: string, kind: IdentityKind): Promise<string[]>;

  /** Everyone in the workspace who can log in: who company knowledge is shared with. */
  listMemberIds(): Promise<string[]>;

  /** Removed and sent their own data before then, and not back since. Call under the write lock. */
  wasRemovedBefore(personId: string, before: Date): Promise<boolean>;

  /** What only they could see is gone: from now on they are a contact like any other. */
  finishRemoval(personId: string): Promise<void>;
}
