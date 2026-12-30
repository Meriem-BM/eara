import { isAsking } from '../hearing/lines.ts';
import type { NameMatcher } from '../hearing/name.ts';
import type { Awaited, Heard, Meaning } from '../types/background.ts';

// The one place that decides whether a line answers what the assistant asked someone.

type Reads = Pick<
  NameMatcher,
  'saysYes' | 'startsWithYes' | 'saysNo' | 'saysStop' | 'takesItBack' | 'isDismissal'
>;

/** What the line means for what was asked. Null when it is about something else. */
export function readReply(
  name: Reads,
  asked: Awaited['kind'],
  line: string,
  { words, isCalled }: Pick<Heard, 'words' | 'isCalled'>,
): Meaning | null {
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
  return name.takesItBack(words) ? 'no' : 'maybe';
}
