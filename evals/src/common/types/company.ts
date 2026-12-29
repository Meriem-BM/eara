import type { FernwayPerson } from '@eara/db/seed';
import type { z } from 'zod';
import type { CompanyFile, MockToolsFile } from '../schemas/company.ts';

/** A company we made up, with everything its files say. */
export interface Company extends z.infer<typeof CompanyFile> {
  slug: string;
  dir: string;
  workspace: { id: string; name: string };
  people: FernwayPerson[];
  mockTools: z.infer<typeof MockToolsFile>;
}

/** As much of a company as asking it questions needs. A public test has no more than this. */
export type AskedCompany = Pick<Company, 'workspace' | 'askDay' | 'people'>;
