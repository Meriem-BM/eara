import { z } from 'zod';
import { FOLLOW_UP } from '../../follow-up/follow-up.ts';
import { defineTerminalTool } from '../definition.ts';

// The model only says which call. What was asked is read from the asker's own message, so nothing
// the run has read from memory can reach the draft.

export const FollowUpInput = z.object({
  who: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .describe(
      'The person or company the call was with, by name. Null for their latest call with someone from outside.',
    ),
});

export const draftFollowUpTool = defineTerminalTool({
  name: FOLLOW_UP,
  description:
    'Finish with a message the asker can send to the customer, supplier or other outsider they had a call with: a follow-up, a recap for them, an email after the call. Also to change one you gave them ("shorter", "warmer", "leave out the price"). It reads the call and writes the message itself, so look nothing up first. It sends nothing.',
  input: FollowUpInput,
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'followUps',
});
