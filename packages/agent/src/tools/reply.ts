import { z } from 'zod';
import { defineTerminalTool } from './kit.ts';

// Words of its own, for what isn't about the team's work. Nothing here can be checked
// against memory, so the loop stops offering it once a run has read any: from then on,
// only a cited `answer` may finish, and no fact about the company goes out unchecked.

export const ReplyInput = z.object({
  text: z
    .string()
    .min(1)
    .max(4000)
    .describe('What you say, written for the channel and place you are in.'),
});

export const replyTool = defineTerminalTool({
  name: 'reply',
  description:
    'Finish in your own words when the message is not about the team or its work: a greeting, thanks, small talk, a general question, help writing or thinking something through. Never state anything about the company, its people or its work here; look that up and finish with `answer`. Not offered once you have looked anything up.',
  input: ReplyInput,
  surfaces: ['chat', 'email'],
});
