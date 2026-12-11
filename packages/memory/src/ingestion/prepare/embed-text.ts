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
  parts.push(`Date: ${date.toISOString().slice(0, 10)}`);
  return parts.join('\n');
}
