import type { TracedStep, TracedToolStep } from '@eara/core';
import { ACTION_TOOLS } from '../constants/action-tools.ts';
import type { ExpectedAction } from '../schemas/case.ts';
import { contains } from '../utils/check.ts';

// Which calls a run made, and whether one is the call a case asked for.

/** How the trace marks a change that still waits for a yes. */
const PROPOSED = 'proposed';

export const isAction = ({ tool }: TracedToolStep): boolean => ACTION_TOOLS.has(tool);

export const isPlan = ({ tool }: TracedToolStep): boolean => tool === 'plan';

/** The calls that ran. Refused, failed and merely proposed ones changed and read nothing. */
export const ranIn = (steps: readonly TracedStep[]): TracedToolStep[] =>
  steps.filter(
    (step): step is TracedToolStep =>
      step.kind === 'tool' && step.errorCode === null && step.output !== PROPOSED,
  );

/** The expected calls that nothing matched, in words. */
export const unmetIn = (
  expected: readonly ExpectedAction[],
  calls: readonly TracedToolStep[],
): string[] =>
  expected
    .filter((want) => !calls.some((call) => matches(want, call)))
    .map((want) => describeCall(want));

export const describeCall = ({ tool, input }: { tool: string; input: unknown }): string =>
  `${tool} ${JSON.stringify(input)}`;

function matches(want: ExpectedAction, { tool, input }: TracedToolStep): boolean {
  if (tool !== want.tool || !isRecord(input)) return false;
  const asAsked = Object.entries(want.input).every(([key, value]) =>
    valueMatches(value, input[key]),
  );
  return asAsked && timeMatches(want, input);
}

/** For a booking: it starts when asked, and overlaps nothing it must avoid. */
function timeMatches(
  { startWithin, avoid = [] }: ExpectedAction,
  input: Record<string, unknown>,
): boolean {
  if (startWithin === undefined && avoid.length === 0) return true;
  const start = typeof input.start === 'string' ? Date.parse(input.start) : Number.NaN;
  if (Number.isNaN(start)) return false;

  const minutes = typeof input.minutes === 'number' ? input.minutes : 0;
  const end = start + minutes * 60_000;
  const inWindow =
    startWithin === undefined ||
    (start >= Date.parse(startWithin[0]) && start <= Date.parse(startWithin[1]));
  return (
    inWindow && avoid.every(([from, to]) => end <= Date.parse(from) || start >= Date.parse(to))
  );
}

/** Strings match when contained (any case), and arrays when every wanted item is matched. */
function valueMatches(want: unknown, got: unknown): boolean {
  if (typeof want === 'string') return typeof got === 'string' && contains(got, want);
  if (Array.isArray(want)) {
    return (
      Array.isArray(got) && want.every((item) => got.some((value) => valueMatches(item, value)))
    );
  }
  return want === got;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
