import { createContradictionChecker } from '@llm/tasks/contradiction/checker.ts';
import { captureLogs, replyingJson } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const LAUNCH = '00000000-0000-4000-8000-00000000000a';

describe('contradiction checker', () => {
  it('keeps only conflicts that quote the talk exactly and cite a given record', async () => {
    const checker = createContradictionChecker({
      model: replyingJson({
        conflicts: [
          { reason: 'date moved', record: 1, quote: 'we launch on December 15', confidence: 0.9 },
          {
            reason: 'no such record',
            record: 4,
            quote: 'we launch on December 15',
            confidence: 0.9,
          },
          { reason: 'paraphrase', record: 1, quote: 'launch is mid-December', confidence: 0.9 },
        ],
      }),
      modelRef: 'openai:mock-model',
      prompt: 'CHECK PROMPT',
      promptVersion: 1,
      timeoutMs: 5_000,
      telemetry: captureLogs().telemetry,
    });

    const result = await checker.check({
      lines: [
        {
          at: new Date('2026-12-12T10:00:00Z'),
          speaker: 'Omar Said',
          text: 'So we launch on December 15, right?',
        },
      ],
      records: [
        { id: LAUNCH, content: 'The launch is on 2027-01-20.', validFrom: new Date('2026-11-19') },
      ],
    });

    expect(result.conflicts).toEqual([
      { recordId: LAUNCH, quote: 'we launch on December 15', confidence: 0.9 },
    ]);
  });
});
