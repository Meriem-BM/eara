import { connectProviders } from '@llm/setup/providers.ts';
import { embedMany, generateText } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';

const GATEWAY = 'ai-gateway.vercel.sh';
const OPENAI = 'api.openai.com';

afterEach(() => vi.unstubAllGlobals());

/** Makes one call of each kind, and says where each one went and what it sent. */
async function callEach(keys: Parameters<typeof connectProviders>[0]) {
  const sent: { host: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    sent.push({ host: new URL(url).host, body: JSON.parse(String(init.body)) });
    return Response.json({ error: { message: 'no' } }, { status: 400 });
  });

  const providers = connectProviders(keys);
  const ask = { prompt: 'hi', maxRetries: 0 };
  const thinkLess = { openai: { reasoningEffort: 'none' } };
  await generateText({
    model: providers.languageModel('openai:model-a'),
    providerOptions: thinkLess,
    ...ask,
  }).catch(() => {});
  await embedMany({
    model: providers.embeddingModel('openai:embed-b'),
    values: ['hi'],
    maxRetries: 0,
  }).catch(() => {});
  await generateText({ model: providers.realtimeLanguageModel('openai:model-a'), ...ask }).catch(
    () => {},
  );
  return sent;
}

describe('connectProviders', () => {
  it('sends everything to OpenAI without a gateway key', async () => {
    const sent = await callEach({ OPENAI_API_KEY: 'sk-test' });
    expect(sent.map(({ host }) => host)).toEqual([OPENAI, OPENAI, OPENAI]);
  });

  it('keeps live meetings on OpenAI when both keys are set', async () => {
    const sent = await callEach({ AI_GATEWAY_API_KEY: 'gw-test', OPENAI_API_KEY: 'sk-test' });
    expect(sent.map(({ host }) => host)).toEqual([GATEWAY, GATEWAY, OPENAI]);
  });

  it('asks the gateway for zero data retention on every call, beside its own options', async () => {
    const sent = await callEach({ AI_GATEWAY_API_KEY: 'gw-test' });
    expect(sent.map(({ host }) => host)).toEqual([GATEWAY, GATEWAY, GATEWAY]);

    const gateway = { zeroDataRetention: true };
    expect(sent.map(({ body }) => body['providerOptions'])).toEqual([
      { gateway, openai: { reasoningEffort: 'none' } },
      { gateway },
      { gateway },
    ]);
  });
});
