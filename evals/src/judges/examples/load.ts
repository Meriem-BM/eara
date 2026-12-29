import { join } from 'node:path';
import { z } from 'zod';
import { DATASETS_DIR } from '../../common/constants/paths.ts';
import { readJson } from '../../common/utils/json.ts';
import { JudgeExample } from '../schemas/examples.ts';

// What each judge is shown, and whether it is right: planted mistakes it must catch.

export const loadJudgeExamples = () =>
  readJson(join(DATASETS_DIR, 'checks', 'judges.json'), z.array(JudgeExample));
