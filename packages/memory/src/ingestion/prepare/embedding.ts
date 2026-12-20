import { EaraError, type Embedder } from '@eara/core';
import { day } from '../../utils/text.ts';

/** What gets embedded for a record, so search finds it by topic, people or date. */
export interface EmbedTextInput {
  content: string;
  entityNames: readonly string[];
  personNames: readonly string[];
  date: Date;
}

export function buildEmbedText({
  content,
  entityNames,
  personNames,
  date,
}: EmbedTextInput): string {
  const parts = [content];
  if (entityNames.length > 0) parts.push(`About: ${entityNames.join(', ')}`);
  if (personNames.length > 0) parts.push(`People: ${personNames.join(', ')}`);
  parts.push(`Date: ${day(date)}`);
  return parts.join('\n');
}

/** One batch call; a reply with the wrong number of vectors is model junk, not a bug. */
export async function embedAll(
  embedder: Embedder,
  texts: readonly string[],
): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const vectors = await embedder.embed(texts);
  if (
    vectors.length !== texts.length ||
    vectors.some((vector) => vector.length !== embedder.dims)
  ) {
    throw new EaraError(
      'model_output_invalid',
      'embedder returned the wrong number or size of vectors',
    );
  }
  return vectors;
}
