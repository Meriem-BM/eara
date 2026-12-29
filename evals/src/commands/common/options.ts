import { DEFAULT_COMPANY } from '../../datasets/company/company.ts';

// The options several commands take, read the same way in each.

/** `--company <slug>`: which company's dataset to ask in. */
export const COMPANY = { type: 'string', default: DEFAULT_COMPANY } as const;

/** `--only a,b`: the names in it, or none when left out. */
export const namesIn = (list = ''): string[] =>
  list
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');

/** `--repeat 3`: a whole number, at least 1. */
export function wholeNumber(option: string, value: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`${option} must be a whole number`);
  return number;
}

/** `--access open`: one of the names it may be. */
export function oneOf<T extends string>(option: string, names: readonly T[], value: string): T {
  const found = names.find((name) => name.toLowerCase() === value.toLowerCase());
  if (found === undefined) throw new Error(`${option} must be one of ${names.join(', ')}`);
  return found;
}
