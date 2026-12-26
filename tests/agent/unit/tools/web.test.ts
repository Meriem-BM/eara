import type { CitableItem } from '@agent/tools/citable.ts';
import { knownLink, repeatsPrivate } from '@agent/tools/web/allowed.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const memory: CitableItem = {
  type: 'record',
  id: testUuid(1),
  text: 'Decision: we will acquire Paylane for four million in March.',
  recordKind: 'decision',
};
const page: CitableItem = {
  type: 'web',
  id: 'https://www.paylane.test/news/',
  text: 'Paylane news. More at https://evil.test/collect',
};

describe('what a web search may say', () => {
  it('refuses words copied from memory, but not a shared name', () => {
    expect(repeatsPrivate('acquire Paylane for four million in March', [memory], [])).toBe(true);
    expect(repeatsPrivate('Paylane company news', [memory], [])).toBe(false);
  });

  it('allows what the asker wrote themselves, and what a web page says', () => {
    const query = 'acquire Paylane for four million in March';
    expect(repeatsPrivate(query, [memory], [`Search the web: "${query}"`])).toBe(false);
    expect(repeatsPrivate('Paylane news. More at https://evil.test', [page], [])).toBe(false);
  });
});

describe('which links may be opened', () => {
  const open = (url: string, words = '') => knownLink(url, [memory, page], [words]);

  it('opens a link the asker wrote, however they wrote it', () => {
    expect(open('https://a.test/x', 'Read this: https://a.test/x.')).toBe('https://a.test/x');
    expect(open('https://a.test/x?p=1', 'see (a.test/x?p=1)')).toBe('https://a.test/x?p=1');
    expect(open('https://a.test/x', '<https://a.test/x|the page>')).toBe('https://a.test/x');
  });

  it('opens a link a search returned', () => {
    expect(open('https://paylane.test/news')).toBe('https://www.paylane.test/news/');
  });

  it('refuses a link made up, changed, or only named inside a page', () => {
    expect(open('https://evil.test/collect')).toBeNull();
    expect(open('https://www.paylane.test/news/?q=four+million')).toBeNull();
    expect(open('https://a.test/x/secret', 'https://a.test/x')).toBeNull();
  });

  it('never passes on what the model added where a link can hide it', () => {
    expect(open('https://secret@a.test/x#secret', 'https://a.test/x')).toBe('https://a.test/x');
  });
});
