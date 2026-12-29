import { join } from 'node:path';
import { type FernwayPerson, loadFernwayPeople, stableUuid } from '@eara/db/seed';
import type { z } from 'zod';
import { DATASETS_DIR } from '../../config/paths.ts';
import { readJson } from '../common/utils/json.ts';
import { CompanyFile, MockToolsFile } from './schemas.ts';

// A company we made up: its own folder under datasets/ holds who works there, what it said in
// its meetings, the questions and cases, and the world its mock tools act on. Each gets its own
// workspace, so two companies never share memory.

export const DEFAULT_COMPANY = 'fernway';

export interface Company extends z.infer<typeof CompanyFile> {
  slug: string;
  dir: string;
  workspace: { id: string; name: string };
  people: FernwayPerson[];
  mockTools: z.infer<typeof MockToolsFile>;
}

/** As much of a company as asking it questions needs. A public test has no more than this. */
export type AskedCompany = Pick<Company, 'workspace' | 'askDay' | 'people'>;

export function loadCompany(slug: string = DEFAULT_COMPANY): Company {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`--company: ${slug} is not a dataset folder`);
  const dir = join(DATASETS_DIR, slug);

  const file = readJson(join(dir, 'company.json'), CompanyFile);
  const people = loadFernwayPeople(join(dir, 'people.json'));
  for (const name of [...file.groupReaders, file.calendarOwner]) {
    if (!people.some((person) => person.name === name)) {
      throw new Error(`${slug}/company.json: ${name} is not in people.json`);
    }
  }

  return {
    ...file,
    slug,
    dir,
    // The Fernway workspace keeps the id it always had, so its snapshots still apply.
    workspace: { id: stableUuid(`workspace:${slug}-eval`), name: `${file.name} (evals)` },
    people,
    mockTools: readJson(join(dir, 'mock-tools.json'), MockToolsFile),
  };
}
