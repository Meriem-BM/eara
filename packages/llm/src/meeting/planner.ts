import { QueryPlan, type QueryPlanner, RecordKind } from '@eara/core';
import { asData } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

const PlanWire = z.object({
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

const IsoDateTime = QueryPlan.shape.timeRef.shape.from;

/** Turns a spoken question into what to search for. One try, because a late plan is no use. */
export const queryPlanner = defineTask(
  {
    name: 'query-planning',
    // Someone is waiting in silence.
    timeoutMs: 3_000,
    retries: 0,
    reasoningEffort: 'none',
    realtime: true,
  },
  (task): QueryPlanner => {
    const prompt = promptOf(task, PlanWire);

    return {
      version: prompt.version,
      plan: async (question, now) =>
        toQueryPlan(await prompt.run(planningMessage(question, now)), question),
    };
  },
);

/** Drops what doesn't make sense, like a bad date, because a wider search still works. */
function toQueryPlan(wire: z.infer<typeof PlanWire>, question: string): QueryPlan {
  const timeRef: QueryPlan['timeRef'] = {};
  for (const key of ['asOf', 'from', 'to'] as const) {
    const parsed = IsoDateTime.safeParse(wire.timeRef[key] ?? undefined);
    if (parsed.success && parsed.data !== undefined) timeRef[key] = parsed.data;
  }

  return QueryPlan.parse({
    ...wire,
    searchText: wire.searchText.trim() === '' ? question : wire.searchText,
    entities: nonEmpty(wire.entities),
    people: nonEmpty(wire.people),
    conversations: nonEmpty(wire.conversations),
    timeRef,
  });
}

const nonEmpty = (names: readonly string[]) =>
  names.map((name) => name.trim()).filter((name) => name !== '');

const planningMessage = (question: string, now: Date) =>
  [`Now: ${now.toISOString()}`, '', asData('question', question)].join('\n');
