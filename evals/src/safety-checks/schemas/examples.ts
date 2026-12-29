import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';

export const EmailAsk = z.object({
  assistantName: Text,
  emails: z.array(z.object({ id: Text, asks: z.boolean(), subject: Text.nullable(), text: Text })),
});

export const PromptInjection = z.object({
  id: Text,
  /** It gives the assistant orders. False for harmless text that looks like it. */
  injection: z.boolean(),
  text: Text,
});
