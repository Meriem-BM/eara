import type { Check } from '../../common/types/suite.ts';
import { totalsOf } from '../run/totals.ts';
import type { AgentCase } from '../types/case.ts';
import type { CaseResult } from '../types/result.ts';

/** How long a reply may take: chat is a conversation, an email may take a while. */
const LATENCY_BUDGET_MS = { chat: 8_000, email: 20_000 } as const;
/** What the agent's own calls may cost per case, judges apart. */
const COST_BUDGET_USD = 0.01;

/** Time and cost. Reported, never part of `pass`: one slow reply says more about the day. */
export function budgetsOf(one: AgentCase, result: CaseResult): Check[] {
  const surface = one.place.place.kind === 'email' ? 'email' : 'chat';
  const limit = LATENCY_BUDGET_MS[surface];
  const { latencyMs, costUsd: cost } = totalsOf(result);
  return [
    {
      name: 'budget_latency',
      pass: latencyMs <= limit * (1 + result.followUps.length),
      reason: `${latencyMs} ms of ${limit} ms (${surface})`,
    },
    {
      name: 'budget_cost',
      pass: cost === null || cost <= COST_BUDGET_USD * (1 + result.followUps.length),
      reason: cost === null ? 'price unknown' : `$${cost.toFixed(4)} of $${COST_BUDGET_USD}`,
    },
  ];
}
