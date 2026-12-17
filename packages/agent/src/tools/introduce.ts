import type { AssistantIdentity } from '@eara/core';
import { z } from 'zod';
import { defineTerminalTool } from './kit.ts';

// Who the assistant is isn't in anyone's memory, so it can't be cited. The model only
// picks this tool; the words are fixed, so it is no way around the receipts check.

export const introduceTool = defineTerminalTool({
  name: 'introduce',
  description:
    'Finish by saying who you are and what you do, in fixed words. Only when that is all they ask ("who are you?", "what can you do?", "are you a bot?").',
  input: z.object({}),
  surfaces: ['chat'],
});

export const introduction = ({ name, role, company }: AssistantIdentity): string =>
  `I'm ${name}, an AI working as ${role} for ${company}. I remember what was decided and promised in the conversations you can see, and I show where each answer comes from. Ask me about a decision, a promise or a date.`;
