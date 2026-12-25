import type { SensitiveKind } from '@eara/core';
import { redactSecrets, repeatsVerbatim } from '@eara/guard';
import type { Wording } from '../../wording/wording.ts';

// Edits the text of a reply, so nothing private goes out and nothing important is left unsaid.

/** A group reply may not repeat this many characters in a row from a calendar. */
const MAX_CALENDAR_QUOTE = 20;

const EDITS = ['secret', 'calendar', 'change', 'noted'] as const;
type Edit = (typeof EDITS)[number];

interface RedactContext {
  /** Other people will read the reply. */
  shared: boolean;
  calendarTexts: readonly string[];
  /** What happened to the run's changes, when the reply has to say it. */
  change: string | null;
  /** Secrets we removed from the asker's message. */
  removed: readonly SensitiveKind[];
  wording: Wording;
}

export function redactReply(
  reply: string,
  { shared, calendarTexts, change, removed, wording }: RedactContext,
): { answer: string; edits: Edit[] } {
  const { text, kinds } = redactSecrets(reply);
  const showsCalendar =
    shared && calendarTexts.some((each) => repeatsVerbatim(text, each, MAX_CALENDAR_QUOTE));
  const answer = showsCalendar ? wording.privacy.privateOnly : text;

  // An empty reply stays empty.
  const changeLine = answer === '' ? null : change;
  const removedLine = answer === '' ? null : removedNote(removed, wording);

  const made: Record<Edit, boolean> = {
    secret: kinds.length > 0,
    calendar: showsCalendar,
    change: changeLine !== null,
    noted: removedLine !== null,
  };
  return {
    answer: [answer, changeLine, removedLine].filter((line) => line !== null).join('\n\n'),
    edits: EDITS.filter((edit) => made[edit]),
  };
}

function removedNote(removed: readonly SensitiveKind[], wording: Wording): string | null {
  if (removed.length === 0) return null;
  const { secrets, leftOut } = wording.privacy;
  const words = [...new Set(removed)].map((kind) => secrets[kind]);
  return leftOut(new Intl.ListFormat(wording.locale).format(words));
}
