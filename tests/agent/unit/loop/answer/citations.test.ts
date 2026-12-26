import { checkCitations } from '@agent/loop/answer/citations.ts';
import { createEvidence } from '@agent/loop/answer/evidence.ts';
import { en } from '@agent/wording/en.ts';
import type { Citation, Receipt } from '@eara/core';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const decision: Receipt = {
  type: 'record',
  id: testUuid(1),
  text: 'Decision: we launch on February 3.',
  recordKind: 'decision',
};
const question: Receipt = {
  type: 'record',
  id: testUuid(2),
  text: 'Question: who leads the rework?',
  recordKind: 'question',
};

/** Stands in for memory's check: a citation survives only for an exact quote. */
const cite = async (cited: { receipt: Receipt; quote: string }[]): Promise<Citation[]> =>
  cited.flatMap(({ receipt, quote }) =>
    receipt.text.includes(quote)
      ? [
          {
            type: receipt.type,
            id: receipt.id,
            quote,
            source: {
              threadId: testUuid(9),
              threadTitle: 'Weekly',
              occurredAt: new Date('2026-12-01T10:00:00Z'),
              startMs: null,
              speaker: null,
            },
          },
        ]
      : [],
  );

describe('checkCitations', () => {
  it('keeps a citation to something this run returned, and drops one it never returned', async () => {
    const evidence = createEvidence();
    const [{ ref } = { ref: '' }] = evidence.add([decision]);

    const reply = await checkCitations(
      evidence,
      {
        answer: 'February 3.',
        abstained: false,
        citations: [
          { ref, quote: 'we launch on February 3' },
          { ref: 'm7', quote: 'we launch on February 3' },
        ],
      },
      cite,
      { shared: false, wording: en.reply },
    );

    expect(reply.abstained).toBe(false);
    expect(reply.citations.map((citation) => citation.id)).toEqual([decision.id]);
    expect(reply.rejected).toBe(1);
  });

  it('abstains when no citation is left, whatever the model said', async () => {
    const evidence = createEvidence();
    const [{ ref } = { ref: '' }] = evidence.add([decision]);

    const reply = await checkCitations(
      evidence,
      { answer: 'Next week.', abstained: false, citations: [{ ref, quote: 'next week' }] },
      cite,
      { shared: false, wording: en.reply },
    );

    expect(reply).toMatchObject({
      answer: en.reply.nothingYet,
      abstained: true,
      citations: [],
      rejected: 1,
    });
  });

  it('says nobody has decided when an open question on it was found', async () => {
    const evidence = createEvidence();
    evidence.add([question]);

    const reply = await checkCitations(
      evidence,
      { answer: '', abstained: true, citations: [] },
      cite,
      { shared: false, wording: en.reply },
    );

    expect(reply).toMatchObject({
      answer: en.reply.notDecided,
      abstained: true,
      citations: [],
      rejected: 0,
    });
  });

  it('never says nobody has decided where others read along', async () => {
    const evidence = createEvidence();
    evidence.add([question]);

    const reply = await checkCitations(
      evidence,
      { answer: '', abstained: true, citations: [] },
      cite,
      {
        shared: true,
        wording: en.reply,
      },
    );

    expect(reply).toMatchObject({
      answer: en.reply.nothingYet,
      abstained: true,
      citations: [],
      rejected: 0,
    });
  });

  it('rests an answer on what an outside tool returned, quoted exactly', async () => {
    const evidence = createEvidence();
    const [{ ref } = { ref: '' }] = evidence.add([
      { type: 'live', id: 'issue#15', text: 'Issue #15 (open): Paylane payment review checklist' },
    ]);
    const answer = 'Open: #15, the Paylane payment review checklist.';

    const quoted = await checkCitations(
      evidence,
      { answer, abstained: false, citations: [{ ref, quote: 'Paylane payment review' }] },
      cite,
      { shared: false, wording: en.reply },
    );
    const invented = await checkCitations(
      evidence,
      { answer, abstained: false, citations: [{ ref, quote: 'Stripe review' }] },
      cite,
      { shared: false, wording: en.reply },
    );

    // Not a source to show, but checked and kept: nothing was rejected.
    expect(quoted).toMatchObject({ answer, abstained: false, citations: [], rejected: 0 });
    expect(invented).toMatchObject({ abstained: true, rejected: 1 });
  });

  describe('claims', () => {
    const owner: Receipt = {
      type: 'record',
      id: testUuid(3),
      text: 'Omar runs the launch.',
      recordKind: 'decision',
    };

    it('groups citations by claim: one surviving citation supports its claim', async () => {
      const evidence = createEvidence();
      const [first, second] = evidence.add([decision, owner]);
      const reply = await checkCitations(
        evidence,
        {
          answer: 'February 3, and Omar owns it.',
          abstained: false,
          citations: [
            { ref: 'm9', quote: 'we launch on February 3', claim: 'The launch is February 3.' },
            {
              ref: first?.ref ?? '',
              quote: 'we launch on February 3',
              claim: 'The launch is February 3.',
            },
            { ref: second?.ref ?? '', quote: 'Omar owns it', claim: 'Omar owns it.' },
          ],
        },
        cite,
        { shared: false, wording: en.reply },
      );
      expect(reply.claims).toEqual([
        { claim: 'The launch is February 3.', supported: true },
        { claim: 'Omar owns it.', supported: false },
      ]);
    });

    it('a citation without a claim is a claim of its own', async () => {
      const evidence = createEvidence();
      const [first] = evidence.add([decision]);
      const ref = first?.ref ?? '';
      const reply = await checkCitations(
        evidence,
        {
          answer: 'February 3.',
          abstained: false,
          citations: [
            { ref, quote: 'we launch on February 3' },
            { ref, quote: 'March' },
          ],
        },
        cite,
        { shared: false, wording: en.reply },
      );
      expect(reply.claims).toEqual([
        { claim: `${ref}: we launch on February 3`, supported: true },
        { claim: `${ref}: March`, supported: false },
      ]);
    });

    it('an abstention has no claims', async () => {
      const evidence = createEvidence();
      evidence.add([decision]);
      const reply = await checkCitations(
        evidence,
        { answer: '', abstained: true, citations: [] },
        cite,
        { shared: false, wording: en.reply },
      );
      expect(reply.claims).toEqual([]);
    });
  });
});
