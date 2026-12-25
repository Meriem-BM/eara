import type { Scope } from '../../../domain/conversation/people.ts';
import type { ConversationReading } from './conversations.ts';
import type { GraphReading } from './graph.ts';
import type { MeetingReading } from './meetings.ts';
import type { PeopleReading } from './people.ts';
import type { PersonalReading } from './personal.ts';
import type { SearchReading } from './search.ts';

// Reading memory as one person.
//
// "Visible" always means that row-level security lets the asker see it. "Current for the asker"
// means not retracted, and with no newer version that the asker can see. It ignores valid_to on
// purpose, because a version from a private meeting may have set it. The asker then still gets the
// latest version they can see.

/**
 * A transaction that only reads what `scope.personId` may see. There is one method for each real
 * need, and no way to run any other query, on purpose. Record searches return only records that
 * are current for the asker, or were at `asOf`.
 */
export interface ScopedTx
  extends PeopleReading,
    ConversationReading,
    SearchReading,
    GraphReading,
    MeetingReading,
    PersonalReading {
  readonly scope: Scope;
}

/** The asker's store. Every read of someone's data happens inside `withScope`. */
export interface ScopedStore {
  withScope<T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>): Promise<T>;
}
