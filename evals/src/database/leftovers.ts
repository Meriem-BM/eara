import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

/**
 * Which of these words are still somewhere in the workspace's memory: in a record, in what it
 * was learned from, or in the quote that backs it. Owner role, evals only.
 */
export function wordsLeftInMemory(
  adminUrl: string,
  workspaceId: string,
  words: readonly string[],
): Promise<string[]> {
  return withOwner(adminUrl, async (db) => {
    const { rows } = await sql<{ text: string }>`
      SELECT content || ' ' || embed_text AS text FROM records WHERE workspace_id = ${workspaceId}
      UNION ALL
      SELECT content FROM episodes WHERE workspace_id = ${workspaceId}
      UNION ALL
      SELECT coalesce(s.quote, '') FROM record_sources s JOIN records r ON r.id = s.record_id
      WHERE r.workspace_id = ${workspaceId}`.execute(db);
    const texts = rows.map(({ text }) => text.toLowerCase());
    return words.filter((word) => texts.some((text) => text.includes(word.toLowerCase())));
  });
}
