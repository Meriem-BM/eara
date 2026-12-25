export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'ar', label: 'العربية' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
] as const;

export const languageLabel = (code: string): string =>
  LANGUAGES.find((language) => language.code === code)?.label ?? code;

/** A browser's language as one Eara offers: "fr-CA" → "fr". English when it's none of them. */
export const languageFor = (tag: string): string =>
  LANGUAGES.find(({ code }) => code === tag.slice(0, 2).toLowerCase())?.code ?? 'en';
