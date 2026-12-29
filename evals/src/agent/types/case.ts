import type { Category } from '../constants/categories.ts';
import type { PlaceId } from '../constants/places.ts';
import type { ExpectedFinish, RawCase } from '../schemas/case.ts';
import type { CategoryRules } from './category.ts';
import type { Place } from './place.ts';

/** One case in one place: what the provider runs and the checks grade. */
export interface AgentCase extends Omit<RawCase, 'where' | 'readers' | 'expect' | 'followUps'> {
  category: Category;
  rules: CategoryRules;
  place: Place;
  /** Everyone the reply goes to, the asker first. */
  readers: string[];
  expect: Omit<RawCase['expect'], 'finish'> & { finish: ExpectedFinish[] };
  followUps: LaterCase[];
}

/** A later turn, as a case of its own that starts so long after the one before. */
export type LaterCase = AgentCase & { minutesLater: number };

/** Where a company's cases are asked, and who reads a group chat by default. */
export interface CaseSetting {
  places: Record<PlaceId, Place>;
  groupReaders: readonly string[];
  /** Every case has to pass every run, whatever its category. */
  heldOut: boolean;
}
