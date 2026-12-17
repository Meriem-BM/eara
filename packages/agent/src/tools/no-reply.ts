import { z } from 'zod';
import { defineTerminalTool } from './kit.ts';

export const noReplyTool = defineTerminalTool({
  name: 'no_reply',
  description:
    'Finish without replying: the message is a note for the team memory and asks nothing of you.',
  input: z.object({}),
  surfaces: ['chat'],
});
