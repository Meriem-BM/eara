import { type Category, type CategoryRules, rulesOf } from './categories.ts';
import type { Place, PlaceId } from './places.ts';
import type { ExpectedFinish, RawCase } from './schema.ts';

// From a case as it is written to the cases that run: one for each place it is asked in.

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
          allowNoReply: false,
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
