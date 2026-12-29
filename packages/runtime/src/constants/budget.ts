export const BUDGET_REASONS = ['steps', 'tool_calls', 'tokens', 'cost', 'time'] as const;

export type BudgetReason = (typeof BUDGET_REASONS)[number];
