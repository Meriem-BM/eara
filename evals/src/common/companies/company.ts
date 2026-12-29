import { join } from 'node:path';
import { loadFernwayPeople, stableUuid } from '@eara/db/seed';
import { DEFAULT_COMPANY } from '../constants/companies.ts';
import { DATASETS_DIR } from '../constants/paths.ts';
import { CompanyFile, MockToolsFile } from '../schemas/company.ts';
import type { Company } from '../types/company.ts';
import { readJson } from '../utils/json.ts';

// Reads a company we made up, from its folder in datasets/. Each has a workspace of its own.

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
