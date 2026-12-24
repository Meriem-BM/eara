import { EaraError, type Embedder } from '@eara/core';
import { day } from '../utils/text.ts';

interface EmbedTextInput {
  content: string;
  entityNames: readonly string[];
  personNames: readonly string[];
  date: Date;
}

/** The text embedded for a record, so search finds it by topic, people or date. */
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

/** Embeds all the texts in one call, and checks that each one got a vector of the right size. */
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
