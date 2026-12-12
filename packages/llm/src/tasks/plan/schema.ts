import { QueryPlan, RecordKind } from '@eara/core';
import { z } from 'zod';

/** Model-facing: every field present, "no date" as null. */
export const PlanWire = z.object({
  searchText: z.string(),
  entities: z.array(z.string()),
  people: z.array(z.string()),
  conversations: z.array(z.string()),
  kinds: z.array(RecordKind),
  timeRef: z.object({
    asOf: z.string().nullable(),
    from: z.string().nullable(),
    to: z.string().nullable(),
  }),
  wantsHistory: z.boolean(),
  wantsWording: z.boolean(),
});
export type PlanWire = z.infer<typeof PlanWire>;

const IsoDateTime = QueryPlan.shape.timeRef.shape.from;

const nonEmpty = (names: readonly string[]) =>
  names.map((name) => name.trim()).filter((name) => name !== '');

/**
 * A plan is only a search aid, so a bad part is dropped instead of failing the
 * question: an unparseable date means no time limit, an empty search text falls
 * back to the question itself.
 */
export function toQueryPlan(wire: PlanWire, question: string): QueryPlan {
  const timeRef: QueryPlan['timeRef'] = {};
  for (const key of ['asOf', 'from', 'to'] as const) {
    const parsed = IsoDateTime.safeParse(wire.timeRef[key] ?? undefined);
    if (parsed.success && parsed.data !== undefined) timeRef[key] = parsed.data;
  }
  return QueryPlan.parse({
    searchText: wire.searchText.trim() === '' ? question : wire.searchText,
    entities: nonEmpty(wire.entities),
    people: nonEmpty(wire.people),
    conversations: nonEmpty(wire.conversations),
    kinds: wire.kinds,
    timeRef,
    wantsHistory: wire.wantsHistory,
    wantsWording: wire.wantsWording,
  });
}
