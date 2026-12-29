import type { AgentReply } from '@eara/core';
import { sourceLine } from '../../common/constants/phrases.ts';

/** More than this and nobody opens them. */
const MAX_SOURCES = 3;

/** On one line, because it is said and not read. */
export const spoken = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Where an answer comes from, for the meeting's chat. Null when nothing was cited. */
export function sourcesOf({ citations }: Pick<AgentReply, 'citations'>): string | null {
  const lines = citations.flatMap((citation) => {
    if (citation.type === 'web') return [`Source: ${citation.url}`];
    return citation.source === null ? [] : [sourceLine(citation.source)];
  });
  return lines.length === 0 ? null : [...new Set(lines)].slice(0, MAX_SOURCES).join('\n');
}
