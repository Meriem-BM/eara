import { createEmailAskChecker } from '@llm/tasks/email-ask/checker.ts';
import { captureLogs, replyingJson, replyingModel } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const checker = (model: ReturnType<typeof replyingModel>) =>
  createEmailAskChecker({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'EMAIL ASK PROMPT',
    promptVersion: 1,
    timeoutMs: 10_000,
    telemetry: captureLogs().telemetry,
  });
const input = {
  assistantName: 'Nova',
  subject: 'Launch',
  text: 'Nova, when did we move the launch to?',
};

describe('email ask checker', () => {
  it('reports what the model decided, under a traceable version', async () => {
    const asks = checker(replyingJson({ reason: 'a question to Nova', asks: true }));
    expect(await asks.asks(input)).toBe(true);
    expect(asks.version).toMatch(/^email-ask@v1-[0-9a-f]+\/openai:mock-model$/);
  });

  it('rejects output that is not the expected shape', async () => {
    await expect(checker(replyingModel('yes')).asks(input)).rejects.toMatchObject({
      code: 'model_output_invalid',
    });
  });
});
