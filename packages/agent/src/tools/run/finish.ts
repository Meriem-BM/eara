import type { AssistantIdentity } from '@eara/core';
import { z } from 'zod';
import { defineTerminalTool } from '../definition.ts';

// The tools that end a run. The loop handles them itself: it checks an answer's
// citations, and decides at each step which of these it offers.

export const AnswerInput = z.object({
  citations: z
    .array(
      z.object({
        ref: z
          .string()
          .describe('The ref of an item a tool returned in this conversation, e.g. m3.'),
        quote: z
          .string()
          .min(1)
          .describe("A short excerpt copied character for character from that item's text."),
        claim: z
          .string()
          .min(1)
          .max(300)
          .optional()
          .describe(
            'The fact in your answer this quote supports. Several citations may support one claim.',
          ),
      }),
    )
    .describe('One per fact in the answer. Empty when abstaining.'),
  answer: z.string().describe('One to three plain sentences; the direct answer first.'),
  abstained: z.boolean().describe('True only when nothing found states what was asked.'),
  parts: z
    .array(
      z.object({
        id: z.string(),
        status: z.enum(['done', 'blocked']),
        note: z.string().max(200).optional(),
      }),
    )
    .optional()
    .describe(
      'When you planned parts: each one, done, or blocked with why (not found, not allowed, out of reach).',
    ),
});
export type AnswerInput = z.infer<typeof AnswerInput>;

export const answerTool = defineTerminalTool({
  name: 'answer',
  description:
    'Finish: give the answer with a citation for each fact, or abstain when nothing found answers it.',
  input: AnswerInput,
  surfaces: ['chat', 'email'],
});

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

// One question back, when the request could mean different things. The run waits for
// the asker's answer; the loop offers it once a run, so it can't ask in a loop.

export const ClarifyInput = z.object({
  question: z
    .string()
    .min(1)
    .max(300)
    .describe(
      'The one question that settles what they mean, in their words; name the options when there are a few.',
    ),
});
export type ClarifyInput = z.infer<typeof ClarifyInput>;

export const clarifyTool = defineTerminalTool({
  name: 'clarify',
  description:
    "Finish by asking one short question, when the request could mean different things and what you found doesn't settle which (two launches, two people named Ana). Don't ask what a lookup can answer. At most once.",
  input: ClarifyInput,
  surfaces: ['chat'],
});

export const noReplyTool = defineTerminalTool({
  name: 'no_reply',
  description:
    'Finish without replying: the message is a note for the team memory and asks nothing of you.',
  input: z.object({}),
  surfaces: ['chat'],
});
