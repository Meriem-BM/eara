import { z } from 'zod';

/** A tool answers in texts, or with a file. Pictures are left out. */
export const Text = z.object({ type: z.literal('text'), text: z.string() });

export const File = z.object({
  type: z.literal('resource'),
  resource: z.object({ text: z.string() }),
});
