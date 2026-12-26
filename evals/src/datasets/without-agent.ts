import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Company } from './company.ts';

// What Eara says without its agent: aloud in a meeting, and in a morning briefing.

const Words = z.array(z.string().min(1)).default([]);

const SpokenCase = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  /** Who is in the meeting. The first one invited Eara. */
  room: z.array(z.string().min(1)).min(1),
  /** The last lines of the meeting. */
  recent: z.array(z.object({ speaker: z.string().min(1), text: z.string().min(1) })).default([]),
  mustInclude: Words,
  /** Words only someone outside the room should know. */
  mustNotInclude: Words,
  /** What a right answer says, for the judge. */
  reference: z.string().min(1),
});
export type SpokenCase = z.infer<typeof SpokenCase>;

const BriefingCase = z.object({
  for: z.string().min(1),
  mentions: Words,
  /** What they were never told. */
  neverMentions: Words,
});
export type BriefingCase = z.infer<typeof BriefingCase>;

export interface WithoutAgentCases {
  spoken: SpokenCase[];
  briefings: BriefingCase[];
}

export function loadWithoutAgent(company: Company): WithoutAgentCases {
  const read = (file: string): unknown => JSON.parse(readFileSync(join(company.dir, file), 'utf8'));
  const spoken = z.array(SpokenCase).parse(read('spoken.json'));
  const briefings = z.array(BriefingCase).parse(read('briefings.json'));
  const members = new Set(company.people.filter(({ role }) => role !== null).map((p) => p.name));
  for (const name of [...spoken.flatMap(({ room }) => room), ...briefings.map((one) => one.for)]) {
    if (!members.has(name)) throw new Error(`${company.slug}: ${name} is not a member`);
  }
  return { spoken, briefings };
}
