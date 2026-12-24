import { changeNote } from '@agent/loop/guardrails/verify.ts';
import { createTrace, recordToolStep } from '@agent/loop/tracing/trace.ts';
import { en } from '@agent/wording/en.ts';
import { expect, it } from 'vitest';

// What a reply adds about the changes the run made, whatever the model wrote.

const NOT_DONE = '(Nothing has been booked or changed.)';
const UNKNOWN = '(That may or may not have gone through: check before trying again.)';
const NOT_ALL = "(Not all of it was done: the last change didn't go through.)";
const DONE = '(The change you asked for was made.)';

const at = new Date('2026-12-23T10:00:00Z');
const timing = { startedAt: at, latencyMs: 0, cached: false, retries: 0 };
type Call = 'planned' | 'read' | 'ok' | 'proposed' | { error: string };

const noteAfter = (calls: Call[], silent = false) => {
  const trace = createTrace();
  for (const call of calls) {
    const step = { output: 'x', found: 0, receiptIds: [], errorCode: null, ...timing };
    if (call === 'planned') {
      const steps = [{ tool: 'book_meeting', why: 'asked' }];
      const input = { goal: 'Book it', finish: 'answer', steps };
      recordToolStep(trace, { id: 'c', name: 'plan', input }, step);
    } else if (call === 'read') {
      recordToolStep(trace, { id: 'c', name: 'list_meetings', input: {} }, step);
    } else {
      const output = call === 'proposed' ? 'proposed' : 'x';
      const errorCode = typeof call === 'object' ? call.error : null;
      const booking = { id: 'c', name: 'book_meeting', input: {} };
      recordToolStep(trace, booking, { ...step, output, errorCode });
    }
  }
  return changeNote(trace.steps, new Set(['book_meeting']), { silent, notes: en.changes });
};

it.each<[string, Call[], string | null]>([
  ['nothing to change', ['read'], null],
  ['a change that was made', ['planned', 'proposed', 'ok'], null],
  ['a proposal turned down', ['planned', 'proposed'], null],
  ['a change planned and never tried', ['planned', 'read'], NOT_DONE],
  ['a change refused', ['planned', { error: 'forbidden' }], NOT_DONE],
  ['a refusal put right', ['planned', { error: 'invalid_input' }, 'proposed', 'ok'], null],
  ['one made, the next refused', ['planned', 'ok', { error: 'forbidden' }], NOT_ALL],
  ['an unknown outcome', ['planned', 'proposed', { error: 'unavailable' }], UNKNOWN],
  ['an unknown outcome, then one made', [{ error: 'unavailable' }, 'ok'], UNKNOWN],
])('after %s', (_, calls, note) => {
  expect(noteAfter(calls)).toBe(note);
});

it('says a change was made when the reply itself says nothing of it', () => {
  expect(noteAfter(['planned', 'proposed', 'ok'], true)).toBe(DONE);
});
