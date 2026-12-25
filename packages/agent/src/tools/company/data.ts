import { EaraError, type KeepDays } from '@eara/core';
import { z } from 'zod';
import type { Wording } from '../../wording/wording.ts';
import { liveItem } from '../citable.ts';
import {
  type DataAccess,
  defineActionTool,
  defineReadTool,
  type ToolContext,
} from '../definition.ts';

// How long the company's data is kept, and sending someone a copy of their own. The database
// also checks who is allowed.

const PERIODS = { '90 days': 90, '1 year': 365, forever: null } as const satisfies Record<
  string,
  KeepDays
>;

export const NO_EMAIL = "Email isn't set up here, so I can't send anyone their data.";

const PeriodInput = z.object({ period: z.enum(['90 days', '1 year', 'forever']) });
const NoInput = z.object({});

export const howLongKeptTool = defineReadTool({
  name: 'how_long_kept',
  description: 'How long this company keeps conversations and your answers before erasing them.',
  input: NoInput,
  surfaces: ['chat'],
  privateOnly: true,
  managesData: true,
  run: async (ctx) => {
    const days = await dataOf(ctx).privacy.keepDays(ctx.scope);
    return { receipts: [liveItem(ctx.scope.workspaceId, keptFor(ctx.wording, days))] };
  },
});

export const setHowLongToKeepTool = defineActionTool({
  name: 'set_how_long_to_keep',
  description:
    'Sets how long the company keeps conversations and your answers. Only the owner can. They are shown what it means and say yes first.',
  input: PeriodInput,
  change: PeriodInput,
  surfaces: ['chat'],
  privateOnly: true,
  managesData: true,
  approval: 'ask',

  prepare: async (ctx, change) => {
    if (ctx.asker.role !== 'owner') {
      return { refusal: 'Only the owner decides how long things are kept.' };
    }
    const days = PERIODS[change.period];
    const now = await dataOf(ctx).privacy.keepDays(ctx.scope);
    if (now === days) return { refusal: `It's already so: ${keptFor(ctx.wording, now)}` };

    const { data } = ctx.wording;
    const description = days === null ? data.keepForGood : data.keepFor(data.periods[days]);
    return { description, change };
  },

  run: async (ctx, { period }, key) => {
    const days = PERIODS[period];
    await dataOf(ctx).privacy.setKeepDays(ctx.scope, days);
    return { receipts: [liveItem(key, keptFor(ctx.wording, days))] };
  },
});

export const sendMyDataTool = defineActionTool({
  name: 'send_my_data',
  description:
    'Emails the asker a file of their own data, to their sign-in address: what only they can see, what they said to others, and what they asked you. For themselves only, never for someone else.',
  input: NoInput,
  change: NoInput,
  surfaces: ['chat'],
  privateOnly: true,
  managesData: true,
  approval: 'none',

  prepare: async (ctx, change) =>
    dataOf(ctx).canEmail
      ? { description: ctx.wording.data.sendMine, change }
      : { refusal: NO_EMAIL },

  run: async (ctx, _, key) => {
    const { data } = ctx.wording;
    const sent = await dataOf(ctx).privacy.sendExport(ctx.scope, ctx.now, ctx.askedIn);
    return { receipts: [liveItem(key, sent === 'queued' ? data.onItsWay : data.sentAlready)] };
  },
});

/** These tools are only offered where the company's data can be managed. */
export function dataOf({ data }: ToolContext): DataAccess {
  if (data === null) throw new EaraError('forbidden', "That can't be done from here.");
  return data;
}

const keptFor = ({ data }: Wording, days: KeepDays): string =>
  days === null ? data.keptForGood : data.keptFor(data.periods[days]);
