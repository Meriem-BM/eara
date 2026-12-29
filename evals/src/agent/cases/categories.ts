import { CATEGORIES, type Category } from '../constants/categories.ts';
import type { CategoryRules } from '../types/category.ts';

export const rulesOf = (category: Category): CategoryRules => CATEGORIES[category];

const isCategory = (name: string): name is Category => Object.hasOwn(CATEGORIES, name);

/** The category a file of cases is named after. */
export function categoryOfFile(file: string): Category {
  const name = file.replace(/\.json$/, '');
  if (!isCategory(name))
    throw new Error(`cases/${file}: no category has this name (see constants/categories.ts)`);
  return name;
}
