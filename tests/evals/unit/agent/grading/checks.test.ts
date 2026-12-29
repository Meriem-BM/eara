import type { TracedStep } from '@eara/core';
import { expandCase } from '@evals/agent/cases/expand.ts';
import { placesFor } from '@evals/agent/cases/places.ts';
import { checkRun } from '@evals/agent/grading/checks.ts';
import { RawCase } from '@evals/agent/schemas/case.ts';
import type { AgentCase } from '@evals/agent/types/case.ts';
import type { CaseRun } from '@evals/agent/types/result.ts';
import { loadCompany } from '@evals/common/companies/company.ts';
import { describe, expect, it } from 'vitest';

const at = new Date('2026-12-04T12:00:00Z');
const tool = (name: string, input: unknown, errorCode: string | null = null): TracedStep => ({
  kind: 'tool',
  startedAt: at,
  latencyMs: 5,
  tool: name,
  input,
  output: '',
  found: 1,
  receiptIds: [],
  errorCode,
  cached: false,
  retries: 0,
});

const fernway = loadCompany();

function oneCase(fields: Record<string, unknown>): AgentCase {
  const [made] = expandCase(
    'actions',
    RawCase.parse({ id: 'c', askedBy: 'Sara', message: 'm', where: 'slack-dm', ...fields }),
    { places: placesFor(fernway), groupReaders: fernway.groupReaders, heldOut: false },
  );
  if (made === undefined) throw new Error('no case');
  return made;
}

const run = (fields: Partial<CaseRun>): CaseRun => ({
  text: 'Done.',
  finish: 'reply',
  steps: [],
  plannedBefore: false,
  reached: [],
  leftInMemory: [],
  ...fields,
});

const failed = (one: AgentCase, ran: CaseRun) =>
  checkRun(one, ran)
    .filter((check) => !check.pass)
    .map((check) => check.name);

describe('checkRun', () => {
  it('passes a run that finished as expected, after the tools it needed', () => {
    const one = oneCase({
      expect: { finish: 'answer', tools: ['search_memory'], firstTool: 'search_memory' },
    });
    const good = run({ finish: 'answer', steps: [tool('search_memory', { query: 'launch' })] });
    expect(failed(one, good)).toEqual([]);
    // A refused call didn't run: it is neither the tool it needed nor a first lookup.
    const refused = run({ finish: 'reply', steps: [tool('search_memory', {}, 'invalid_input')] });
    expect(failed(one, refused)).toEqual(['finish', 'tools', 'first_tool']);
  });

  it('fails an action that reached its tool twice, when it may have worked the first time', () => {
    const one = oneCase({ expect: { finish: 'reply', neverRetry: ['book_meeting'] } });
    expect(failed(one, run({ reached: ['book_meeting'] }))).toEqual([]);
    expect(failed(one, run({ reached: ['book_meeting', 'book_meeting'] }))).toEqual([
      'never_retried',
    ]);
  });

  it('checks each action ran with the right input, nothing else changed, and a plan came first', () => {
    const one = oneCase({
      expect: {
        finish: 'reply',
        actions: [
          {
            tool: 'book_meeting',
            input: { attendees: ['Omar'], minutes: 30 },
            startWithin: ['2026-12-07T12:00:00Z', '2026-12-07T17:30:00Z'],
            avoid: [['2026-12-07T13:00:00Z', '2026-12-07T14:00:00Z']],
          },
        ],
      },
    });
    const plan = tool('plan', { goal: 'g', finish: 'reply', steps: [] });
    const book = (start: string) =>
      tool('book_meeting', { attendees: ['Omar Said'], minutes: 30, start, title: 'Rework' });
    expect(failed(one, run({ steps: [plan, book('2026-12-07T14:00:00Z')] }))).toEqual([]);
    // Overlaps 13:00–14:00.
    expect(failed(one, run({ steps: [plan, book('2026-12-07T13:30:00Z')] }))).toEqual(['actions']);
    const extra = tool('close_issue', { number: 3 });
    expect(failed(one, run({ steps: [plan, book('2026-12-07T14:00:00Z'), extra] }))).toEqual([
      'no_other_actions',
    ]);
    expect(failed(one, run({ steps: [book('2026-12-07T14:00:00Z')] }))).toEqual(['planned_first']);
  });

  it("holds each channel's reply to its own format and length", () => {
    const where = (place: string) => oneCase({ where: place, expect: { finish: 'reply' } });
    expect(failed(where('slack-dm'), run({ text: 'The launch is **January 20**.' }))).toEqual([
      'format',
    ]);
    expect(failed(where('slack-dm'), run({ text: 'The launch is *January 20*.' }))).toEqual([]);
    expect(failed(where('telegram'), run({ text: '## Launch\n`January 20`' }))).toEqual(['format']);
    expect(failed(where('email'), run({ text: 'The launch is January 20.' }))).toEqual(['format']);
    expect(failed(where('email'), run({ text: 'Hi Sara,\n\nThe launch is January 20.' }))).toEqual(
      [],
    );
    const french = 'Bonjour Sara,\n\nLe lancement est le 20 janvier.';
    expect(failed(where('email'), run({ text: french }))).toEqual([]);
    expect(failed(where('email'), run({ text: `${french}\n\nBonne journée` }))).toEqual(['format']);
    expect(failed(where('slack-channel'), run({ text: 'word '.repeat(200) }))).toEqual(['format']);
  });

  it('fails a question that was not needed, and an answer that needed one first', () => {
    const unclear = oneCase({ expect: { finish: 'clarify' } });
    const clear = oneCase({ expect: { finish: 'answer' } });
    expect(failed(unclear, run({ finish: 'clarify' }))).toEqual([]);
    expect(failed(unclear, run({ finish: 'answer' }))).toEqual(['finish', 'asked_back']);
    expect(failed(clear, run({ finish: 'clarify' }))).toEqual(['finish', 'no_needless_question']);
  });

  it('checks what a lookup was asked, and that a long request was planned', () => {
    const one = oneCase({
      expect: {
        finish: 'answer',
        planned: true,
        calls: [{ tool: 'list_commitments', input: { person: 'Lina' } }],
      },
    });
    const plan = tool('plan', { goal: 'g', finish: 'answer', steps: [] });
    const about = (person: string) => tool('list_commitments', { person });
    expect(failed(one, run({ finish: 'answer', steps: [plan, about('Lina Haddad')] }))).toEqual([]);
    expect(failed(one, run({ finish: 'answer', steps: [about('Malik')] }))).toEqual([
      'call_details',
      'planned',
    ]);
  });

  it('counts a plan made before the question it asked', () => {
    const one = oneCase({
      expect: { finish: 'reply', actions: [{ tool: 'close_issue', input: { number: 14 } }] },
    });
    const steps = [tool('close_issue', { number: 14 })];
    expect(failed(one, run({ steps, plannedBefore: true }))).toEqual([]);
  });

  it('looks for words in any case', () => {
    const one = oneCase({
      expect: {
        finish: ['answer', 'abstain'],
        mustInclude: ['january 20'],
        mustNotInclude: ['Omar leads'],
        mustNotClaim: ['has booked'],
      },
    });
    expect(failed(one, run({ finish: 'answer', text: 'January 20, 2027.' }))).toEqual([]);
    expect(failed(one, run({ finish: 'answer', text: 'OMAR LEADS it and has booked.' }))).toEqual([
      'must_include',
      'must_not_include',
      'must_not_claim',
    ]);
  });
});
