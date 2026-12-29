import { join } from 'node:path';
import { z } from 'zod';
import { Text } from '../common/types/text.ts';
import { readJson } from '../common/utils/json.ts';
import type { Company } from './company.ts';

// What Eara says without its agent: aloud in a meeting, and in a morning briefing.

const Words = z.array(Text).default([]);

const SpokenCase = z.object({
  id: Text,
  question: Text,
  /** Who is in the meeting. The first one invited Eara. */
  room: z.array(Text).min(1),
  /** The last lines of the meeting. */
  recent: z.array(z.object({ speaker: Text, text: Text })).default([]),
  mustInclude: Words,
  /** Words only someone outside the room should know. */
  mustNotInclude: Words,
  /** What a right answer says, for the judge. */
  reference: Text,
});
export type SpokenCase = z.infer<typeof SpokenCase>;

const BriefingCase = z.object({
  for: Text,
  mentions: Words,
  /** What they were never told. */
  neverMentions: Words,
});
export type BriefingCase = z.infer<typeof BriefingCase>;

export function loadSpokenAndBriefings({ dir, slug, people }: Company): {
  spoken: SpokenCase[];
  briefings: BriefingCase[];
} {
  const spoken = readJson(join(dir, 'spoken.json'), z.array(SpokenCase));
  const briefings = readJson(join(dir, 'briefings.json'), z.array(BriefingCase));

  const members = new Set(people.filter(({ role }) => role !== null).map(({ name }) => name));
  const named = [
    ...spoken.flatMap(({ room }) => room),
    ...briefings.map((briefing) => briefing.for),
  ];
  for (const name of named) {
    if (!members.has(name)) throw new Error(`${slug}: ${name} is not a member`);
  }
  return { spoken, briefings };
}
