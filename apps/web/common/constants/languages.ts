export const LANGUAGES = [
  { code: 'en', label: 'English', spoken: ['english'] },
  { code: 'fr', label: 'Français', spoken: ['french', 'francais', 'français'] },
  { code: 'ar', label: 'العربية', spoken: ['arabic'] },
  { code: 'es', label: 'Español', spoken: ['spanish', 'espanol', 'español'] },
  { code: 'de', label: 'Deutsch', spoken: ['german', 'deutsch'] },
] as const;

export const languageLabel = (code: string): string =>
  LANGUAGES.find((language) => language.code === code)?.label ?? code;
