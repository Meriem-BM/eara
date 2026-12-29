import { join } from 'node:path';
import { z } from 'zod';
import type { Company } from '../../common/types/company.ts';
import { readJson } from '../../common/utils/json.ts';
import { LiveCase } from '../schemas/live.ts';

// A scripted meeting: who is there, what they say and when, and what Eara should do about it.

export const loadLiveCases = (company: Company): LiveCase[] =>
  readJson(join(company.dir, 'live.json'), z.array(LiveCase));
