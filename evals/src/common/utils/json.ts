import { readFileSync } from 'node:fs';
import type { z } from 'zod';

/** A JSON file, checked against what it should hold. */
export const readJson = <Schema extends z.ZodType>(file: string, schema: Schema) =>
  schema.parse(JSON.parse(readFileSync(file, 'utf8')));

/** A file with one JSON object a line. */
export const parseJsonLines = <Schema extends z.ZodType>(text: string, schema: Schema) =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => schema.parse(JSON.parse(line)));
