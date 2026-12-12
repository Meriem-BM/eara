import { createAddressChecker } from '@llm/tasks/address/checker.ts';
import { captureLogs, replyingJson, replyingModel } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const checker = (model: ReturnType<typeof replyingModel>) =>
  createAddressChecker({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'ADDRESS PROMPT',
    promptVersion: 1,
    timeoutMs: 1_500,
    telemetry: captureLogs().telemetry,
  });
const input = { recent: ['Thursday works.'], line: 'Dira. Can you check the billing migration?' };

describe('address checker', () => {
  it('reports what the model decided', async () => {
    const said = replyingJson({ reason: 'misheard name, then a request', addressed: true });
    expect(await checker(said).check(input)).toBe(true);
  });

  it('rejects output that is not the expected shape', async () => {
    await expect(checker(replyingModel('yes')).check(input)).rejects.toMatchObject({
      code: 'model_output_invalid',
    });
  });
});
