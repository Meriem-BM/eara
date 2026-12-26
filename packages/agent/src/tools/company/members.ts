import { membersCalled } from '@eara/core';
import { z } from 'zod';
import { liveItem } from '../citable.ts';
import { defineActionTool, serviceOf } from '../definition.ts';
import { NO_EMAIL } from './data.ts';

// Removes a member. The database also checks that only the owner can.

export const removeMemberTool = defineActionTool({
  name: 'remove_member',
  description:
    'Removes a member from the company. Only the owner can. They are shown who it is and what happens, and say yes first.',
  input: z.object({
    name: z.string().min(1).describe('The member, as the asker named them, or their address.'),
  }),
  // Keep the exact person, because someone else could have this name by the time they say yes.
  change: z.object({ personId: z.string(), name: z.string() }),
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'data',
  approval: 'ask',

  prepare: async (ctx, { name }) => {
    if (ctx.asker.role !== 'owner') return { refusal: 'Only the owner removes members.' };
    const { canEmail, team } = serviceOf(ctx, 'data');
    if (!canEmail) return { refusal: NO_EMAIL };

    const members = await team.memberAddresses(ctx.scope);
    const [member, ...others] = membersCalled(members, name);
    if (member === undefined) return { refusal: `Nobody on the team is called ${name}.` };
    if (others.length > 0) {
      return {
        refusal: `Which ${name}? More than one member has that name: give their full name.`,
      };
    }
    if (member.personId === ctx.asker.id) return { refusal: "The owner can't remove themselves." };

    return {
      description: ctx.wording.data.remove(member.name, member.email),
      change: { personId: member.personId, name: member.name },
    };
  },

  run: async (ctx, { personId, name }, key) => {
    await serviceOf(ctx, 'data').privacy.removeMember(ctx.scope, personId, ctx.now, ctx.askedIn);
    return { receipts: [liveItem(key, ctx.wording.data.removed(name))] };
  },
});
