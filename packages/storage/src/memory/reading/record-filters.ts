import type { PeopleRef } from '@eara/core';
import type { ExpressionBuilder } from 'kysely';
import { realIdOf } from '../../common/utils/rows.ts';
import { literal } from '../../common/utils/search.ts';
import type { DB, Records } from '../../generated/db.ts';

export type RecordsExpression = ExpressionBuilder<DB & { r: Records }, 'r'>;

/**
 * About something with one of these names, or merged with it. The person has to
 * have heard of both names: finding more would tell them that the other one exists.
 */
export const mentionsEntityNamed = (eb: RecordsExpression, names: readonly string[]) => {
  const lowered = names.map((name) => name.toLowerCase());
  const named = eb
    .selectFrom('entities as named')
    .select(realIdOf('named').as('id'))
    .where((inner) => inner(inner.fn('lower', ['named.canonical_name']), 'in', lowered));
  return eb.exists(
    eb
      .selectFrom('record_entities as re')
      .innerJoin('entities as e', 'e.id', 're.entity_id')
      .select('re.record_id')
      .whereRef('re.record_id', '=', 'r.id')
      .where(realIdOf('e'), 'in', named),
  );
};

/** Said or held by one of these people. */
export const byPeople = (eb: RecordsExpression, people: PeopleRef) =>
  eb.or([namesPerson(eb, 'r.asserted_by', people), namesPerson(eb, 'r.held_by', people)]);

/** This column holds one of these people, by name or by id, or a duplicate of one. */
export const namesPerson = (
  eb: RecordsExpression,
  column: 'r.asserted_by' | 'r.held_by',
  people: PeopleRef,
) =>
  eb(
    column,
    'in',
    eb.selectFrom('people as p').select('p.id').where(realIdOf('p'), 'in', peopleMeant(eb, people)),
  );

/** People with this full name, or this first name, or this id. */
const peopleMeant = (eb: RecordsExpression, { names, personIds }: PeopleRef) =>
  eb
    .selectFrom('people as named')
    .select(realIdOf('named').as('id'))
    .where((inner) =>
      inner.or([
        ...names.flatMap((name) => [
          inner(inner.fn('lower', ['named.display_name']), '=', name.toLowerCase()),
          inner(inner.fn('lower', ['named.display_name']), 'like', `${literal(name)} %`),
        ]),
        ...(personIds.length === 0 ? [] : [inner('named.id', 'in', [...personIds])]),
      ]),
    );

export const saidInThread = (eb: RecordsExpression, threadId: string) =>
  eb.exists(
    eb
      .selectFrom('record_sources as rs')
      .innerJoin('episodes as e', 'e.id', 'rs.episode_id')
      .select('rs.record_id')
      .whereRef('rs.record_id', '=', 'r.id')
      .where('e.thread_id', '=', threadId),
  );
