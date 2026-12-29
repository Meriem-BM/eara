import type { WebPage, WebSearch } from '@eara/core';
import type { Company } from '../../datasets/company/company.ts';

// A small public web. A search finds the pages that share a word with it.

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/** Null for a company with no pages: its cases then run without web search. */
export function createWeb({ webPages }: Company['mockTools']): WebSearch | null {
  if (webPages.length === 0) return null;
  const pages: readonly WebPage[] = webPages;
  return {
    search: async (query) => {
      const asked = [...wordsOf(query)];
      return pages.filter(({ title, text }) => {
        const said = wordsOf(`${title} ${text}`);
        return asked.some((word) => said.has(word));
      });
    },
    read: async (url) => pages.find((page) => page.url === url) ?? null,
  };
}
