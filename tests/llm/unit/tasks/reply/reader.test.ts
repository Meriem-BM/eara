import { createReplyReader } from '@llm/tasks/reply/reader.ts';
import { captureLogs, replyingJson, replyingModel } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const reader = (model: ReturnType<typeof replyingModel>) =>
  createReplyReader({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'REPLY PROMPT',
    promptVersion: 1,
    timeoutMs: 5_000,
    prompts: captureLogs().prompts,
  });

describe('reply reader', () => {
  it('reads what the model decided, under a traceable version', async () => {
    const replies = reader(replyingJson({ reason: 'a plain yes in Spanish', means: 'yes' }));
    expect(await replies.read({ reply: 'sí', expecting: 'decision' })).toBe('yes');
    expect(replies.version).toMatch(/^reply@v1-[0-9a-f]+\/openai:mock-model$/);
  });

  it('reads anything but a go-on as other when asked whether to go on', async () => {
    const replies = reader(replyingJson({ reason: 'a yes, not a retry', means: 'yes' }));
    expect(await replies.read({ reply: 'oui', expecting: 'go_on' })).toBe('other');
  });

  it('rejects output that is not the expected shape', async () => {
    await expect(
      reader(replyingModel('yes')).read({ reply: 'ja', expecting: 'decision' }),
    ).rejects.toMatchObject({ code: 'model_output_invalid' });
  });
});
