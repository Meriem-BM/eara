import { type HttpOptions, isFinal, jsonOf, send } from '@eara/connect';
import { EaraError, type WebPage, type WebSearch } from '@eara/core';
import { z } from 'zod';

// Searches the web and reads pages through Tavily. Tavily opens the pages, so our servers never
// visit a link someone sent. No error raised here carries a query, a link or the key.

const API = 'https://api.tavily.com';
const MAX_RESULTS = 5;
/** About what a chat answer can take in. */
const MAX_PAGE_CHARS = 12_000;

const SearchResponse = z.object({
  results: z.array(z.object({ title: z.string(), url: z.string(), content: z.string() })),
});

const ExtractResponse = z.object({
  results: z.array(z.object({ url: z.string(), raw_content: z.string().nullable() })),
});

export function createTavilySearch({
  apiKey,
  ...http
}: HttpOptions & { apiKey: string }): WebSearch {
  /** Sent once, because every try can cost a credit. The agent decides whether to try again. */
  async function post<T>(path: string, body: object, schema: z.ZodType<T>): Promise<T> {
    const response = await send(http, `${API}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!isFinal(response)) throw new EaraError('unavailable', 'Web search is unavailable');
    if (!response.ok) {
      throw new EaraError('channel_unavailable', 'Web search did not accept the request');
    }
    const parsed = schema.safeParse(await jsonOf(response));
    if (!parsed.success) throw new EaraError('unavailable', 'Web search gave no usable answer');
    return parsed.data;
  }

  return {
    search: async (query) => {
      const body = { query, search_depth: 'basic', max_results: MAX_RESULTS };
      const { results } = await post('/search', body, SearchResponse);
      return results.flatMap(({ title, url, content }): WebPage[] =>
        isWebLink(url) && content.trim() !== '' ? [{ url, title, text: content }] : [],
      );
    },

    read: async (url) => {
      const body = { urls: [url], extract_depth: 'basic', format: 'text' };
      const { results } = await post('/extract', body, ExtractResponse);
      const text = results[0]?.raw_content?.trim() ?? '';
      if (text === '') return null;
      const shown = text.length > MAX_PAGE_CHARS ? `${text.slice(0, MAX_PAGE_CHARS)}…` : text;
      return { url, title: null, text: shown };
    },
  };
}

const isWebLink = (url: string) => /^https?:\/\//i.test(url) && URL.canParse(url);
