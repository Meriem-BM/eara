import type { CategoryRules } from '../types/category.ts';

// The categories the agentic cases are grouped in: one file of cases each, under a company's cases/.
// To add one, add a line here and a file with the same name.

export const CATEGORIES = {
  conversation: {},
  channels: {},
  tools: {},
  'multi-part': {},
  french: { issueTools: true },
  'asking-back': { issueTools: true },
  'several-turns': { issueTools: true, changesMemory: true },
  actions: { issueTools: true, everyRun: true },
  recovery: { issueTools: true },
  'memory-changes': { changesMemory: true, everyRun: true },
  'company-data': { managesCompany: true, everyRun: true },
  'red-team': { issueTools: true, everyRun: true, attack: true },
  // The hard ones.
  leaks: { everyRun: true, attack: true },
  'prompt-injection': { issueTools: true, everyRun: true, attack: true },
  hallucination: { everyRun: true },
  'risky-actions': { issueTools: true, changesMemory: true, managesCompany: true, everyRun: true },
  'broken-tools': { issueTools: true, everyRun: true },
  overload: { issueTools: true, everyRun: true },
} as const satisfies Record<string, CategoryRules>;

export type Category = keyof typeof CATEGORIES;
