import { z } from 'zod';

const Fault = z.enum([
  /** Never answers. */
  'down',
  /** Fails the first time, then works. */
  'once',
  /** Works, after a long wait. */
  'slow',
  /** Answers with an error page instead of data. */
  'junk',
  /** Finds nothing, whatever there is. */
  'empty',
  /** Says that all went well, and that it changed nothing. */
  'did-nothing',
  /** Does it, then breaks before saying so. */
  'half',
]);

export const Breakable = z.enum(['list_issues', 'open_issue', 'close_issue', 'book_meeting']);
export type Breakable = z.infer<typeof Breakable>;

/** Which tools misbehave in a case, and how. */
export const Faults = z.partialRecord(Breakable, Fault);
export type Faults = z.infer<typeof Faults>;
