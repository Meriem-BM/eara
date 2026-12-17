import { LANGUAGES } from '../constants/languages.ts';

export const languageLabel = (code: string): string =>
  LANGUAGES.find((language) => language.code === code)?.label ?? code;
