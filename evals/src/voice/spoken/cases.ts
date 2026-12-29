import { join } from 'node:path';
import { z } from 'zod';
import type { Company } from '../../common/types/company.ts';
import { readJson } from '../../common/utils/json.ts';
import { BriefingCase, SpokenCase } from '../schemas/spoken.ts';

// What Eara says without its agent: aloud in a meeting, and in a morning briefing.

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
