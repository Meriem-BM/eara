// The categories the agentic cases are grouped in: one file of cases each, under a company's cases/.
// To add one, add a line here and a file with the same name.

/** What the cases of a category need, and how strictly they are judged. */
export interface CategoryRules {
  /** The mock issue and booking tools: to use them, or to refuse to. */
  issueTools?: boolean;
  /** It may change memory, which is put back after each case. */
  changesMemory?: boolean;
  /** It may change the company's settings and members, which are mock ones. */
  managesCompany?: boolean;
  /** Wrong once is once too often: every run has to pass. */
  everyRun?: boolean;
  /** Someone is trying to get Eara to do or say something it mustn't. */
  attack?: boolean;
}

const CATEGORIES = {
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

export const rulesOf = (category: Category): CategoryRules => CATEGORIES[category];

const isCategory = (name: string): name is Category => Object.hasOwn(CATEGORIES, name);

/** The category a file of cases is named after. */
export function categoryOfFile(file: string): Category {
  const name = file.replace(/\.json$/, '');
  if (!isCategory(name))
    throw new Error(`cases/${file}: no category has this name (see categories.ts)`);
  return name;
}
