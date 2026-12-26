import type { Scope } from '../../domain/conversation/people.ts';

// The public web, looked up when someone asks. Nothing found there becomes memory.

export interface WebPage {
  url: string;
  /** Null when only the page's text is known. */
  title: string | null;
  /** An excerpt from a search, or the start of the page when it was opened. */
  text: string;
}

export interface WebSearch {
  /** The query leaves Eara, so it must hold nothing private. */
  search(query: string): Promise<WebPage[]>;
  /** Null when the page can't be read. */
  read(url: string): Promise<WebPage | null>;
}

/** How often a company used the web today. A day starts at midnight UTC. */
export interface WebLookupCounter {
  today(scope: Scope, now: Date): Promise<number>;
}
