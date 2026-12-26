import { createTavilySearch } from '@eara/integrations';
import { describe, expect, it } from 'vitest';

// Web search and page reading, at fetch.

function tavily(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const web = createTavilySearch({
    apiKey: 'tvly-secret',
    fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status });
    },
  });
  return { web, calls };
}

describe('web search', () => {
  it('returns pages with a real link and some text', async () => {
    const { web, calls } = tavily({
      results: [
        { title: 'Pricing', url: 'https://stripe.test/pricing', content: '1.5% a card' },
        { title: 'Odd', url: 'javascript:alert(1)', content: 'x' },
        { title: 'Empty', url: 'https://empty.test', content: ' ' },
      ],
    });

    expect(await web.search('stripe pricing')).toEqual([
      { url: 'https://stripe.test/pricing', title: 'Pricing', text: '1.5% a card' },
    ]);
    // Basic is the one-credit search.
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      query: 'stripe pricing',
      search_depth: 'basic',
    });
  });

  it('reads the start of a page, or gives null when it can’t be read', async () => {
    const long = tavily({ results: [{ url: 'https://a.test', raw_content: 'x'.repeat(50_000) }] });
    const page = await long.web.read('https://a.test');
    expect(page?.text).toHaveLength(12_001);

    const none = tavily({ results: [], failed_results: [{ url: 'https://a.test', error: 'no' }] });
    expect(await none.web.read('https://a.test')).toBeNull();
  });

  it('asks once, and its errors never carry the query or the key', async () => {
    for (const [status, code] of [
      [503, 'unavailable'],
      [429, 'unavailable'],
      [401, 'channel_unavailable'],
    ] as const) {
      const { web, calls } = tavily({ detail: 'acme layoffs tvly-secret' }, status);
      const error = await web.search('acme layoffs').catch((thrown: unknown) => thrown);
      expect(error).toMatchObject({ code });
      expect(String(error)).not.toMatch(/acme|tvly/);
      expect(calls).toHaveLength(1);
    }
  });
});
