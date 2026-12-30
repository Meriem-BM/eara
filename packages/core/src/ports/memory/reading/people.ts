import type { Person } from '../../../domain/conversation/people.ts';

// Who is who, as far as the asker may know.

/** A person as the owner needs to know them, to say who is the same as whom. */
export interface KnownPerson {
  id: string;
  /** Who they really are, when they were merged into someone. Else their own id. */
  realId: string;
  name: string;
  email: string | null;
  /** They can sign in. */
  isMember: boolean;
  /** They were removed, and what only they could see isn't erased yet. */
  beingErased: boolean;
  createdAt: Date;
}

/** Someone in a call, as the meeting platform names them. */
export interface MeetingParticipant {
  name: string;
  email: string | null;
}

export interface PeopleReading {
  /** A person in the scope's workspace, or null. Used to check the asker belongs there. */
  findPerson(personId: string): Promise<Person | null>;

  /** People in the scope's workspace, for speaker names. A duplicate has the real one's name. */
  listPeople(personIds: readonly string[]): Promise<Person[]>;

  /** The asker, and the contacts merged into them. */
  listOwnIds(): Promise<string[]>;

  /** Everyone a name or an address can mean, duplicates too: by whole name, else by first name. */
  findPeopleCalled(nameOrEmail: string): Promise<KnownPerson[]>;

  describePeople(personIds: readonly string[]): Promise<KnownPerson[]>;

  /** Everyone in the company who can sign in. */
  listMembers(): Promise<KnownPerson[]>;

  /**
   * The person each participant is, in order: by email, else by a name only one person has. Null
   * when we can't tell, as for a guest with someone's name and an email we don't know.
   */
  matchParticipants(participants: readonly MeetingParticipant[]): Promise<(string | null)[]>;

  /** The person behind each email address, in order. Null for an address we don't know. */
  findPeopleByEmail(emails: readonly string[]): Promise<(string | null)[]>;
}
