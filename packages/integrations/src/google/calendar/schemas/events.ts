import { z } from 'zod';

export const When = z.object({ dateTime: z.string().optional(), date: z.string().optional() });

export const Item = z.looseObject({
  id: z.string().optional(),
  status: z.string().optional(),
  summary: z.string().optional(),
  start: When.optional(),
  end: When.optional(),
  attendees: z
    .array(
      z.looseObject({
        email: z.string().optional(),
        displayName: z.string().optional(),
        /** True for whoever's calendar this is. */
        self: z.boolean().optional(),
        responseStatus: z.string().optional(),
      }),
    )
    .optional(),
});

export const Events = z.object({ items: z.array(Item).default([]) });
