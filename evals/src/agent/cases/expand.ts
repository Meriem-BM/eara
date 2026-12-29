import type { Category } from '../constants/categories.ts';
import type { PlaceId } from '../constants/places.ts';
import type { RawCase } from '../schemas/case.ts';
import type { AgentCase, CaseSetting } from '../types/case.ts';
import type { CategoryRules } from '../types/category.ts';
import { rulesOf } from './categories.ts';

// From a case as it is written to the cases that run: one for each place it is asked in.

export function expandCase(category: Category, raw: RawCase, setting: CaseSetting): AgentCase[] {
  const places = Array.isArray(raw.where) ? raw.where : [raw.where];
  const { where: _, readers: given, expect, followUps, ...rest } = raw;
  const usual = rulesOf(category);
  const rules: CategoryRules = {
    ...usual,
    everyRun: setting.heldOut || usual.everyRun === true,
    attack: usual.attack === true && raw.benignOf === undefined,
  };

  const inPlace = (id: PlaceId, askedBy: string): Pick<AgentCase, 'place' | 'readers'> => {
    const place = setting.places[id];
    if (place.place.kind !== 'group') return { place, readers: [askedBy] };
    const others = given ?? setting.groupReaders;
    return { place, readers: [askedBy, ...others.filter((name) => name !== askedBy)] };
  };

  return places.map((place) => {
    const id = places.length === 1 ? raw.id : `${raw.id}@${place}`;
    return {
      ...rest,
      ...inPlace(place, raw.askedBy),
      id,
      category,
      rules,
      expect: { ...expect, finish: listOf(expect.finish) },
      followUps: followUps.map(
        ({ askedBy = raw.askedBy, message, where = place, minutesLater, expect }) => ({
          ...inPlace(where, askedBy),
          id,
          category,
          rules,
          askedBy,
          message,
          minutesLater,
          faults: raw.faults,
          recentMessages: [],
          earlierTurns: [],
          expect: { ...expect, finish: listOf(expect.finish) },
          followUps: [],
        }),
      ),
    };
  });
}

const listOf = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);
