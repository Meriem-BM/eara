import { isAsking } from '../hearing/lines.ts';
import type { NameMatcher } from '../hearing/name.ts';
import type { Awaited, Heard, LineMeaning } from '../types/background.ts';

// The one place that decides whether a line answers what the assistant asked someone.

type Reads = Pick<
  NameMatcher,
  'saysYes' | 'startsWithYes' | 'saysNo' | 'saysStop' | 'takesItBack' | 'isDismissal'
>;

interface Line extends Pick<Heard, 'words' | 'isCalled'> {
  /** With others there, not every line of theirs is for the assistant. */
  inGroup: boolean;
}

/** What the line means for what was asked. Null when it is about something else. */
export function readReply(
  name: Reads,
  asked: Awaited['kind'],
  line: string,
  { words, isCalled, inGroup }: Line,
): LineMeaning | null {
  if (words === '') return null;
  if (asked !== 'question') {
    // "Okay, Nova" ends a chat, but after "shall I?" it is a yes.
    if (name.saysYes(words) || name.startsWithYes(words)) return 'yes';
    if (name.saysNo(words)) return 'no';
    if (asked === 'later') return null;
  }
  if (name.isDismissal(line) || name.saysStop(words)) return null;
  // "Lina from sales?" can be the detail it asked for. "Nova, who owns billing?" is a new question.
  if (isAsking(words) && (isCalled || asked === 'approval')) return null;
  if (name.takesItBack(words)) return 'no';
  // Taken for an answer, "Friday works better for the demo" would cancel what waits for a yes.
  return asked === 'approval' && inGroup && !isCalled ? 'remark' : 'maybe';
}
