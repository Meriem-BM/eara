import { z } from 'zod';
import { defineTerminalTool } from '../definition.ts';

// The tools that end a run. The loop decides when each one is offered, and checks citations.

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

// For anything that isn't about the team's work. We can't check these words against memory, so
// this tool isn't offered once the run has read any. Then only a cited `answer` can finish.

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

// Memory doesn't say who the assistant is, so this can't be cited. The model only picks the
// tool, and the words are fixed.

export const introduceTool = defineTerminalTool({
  name: 'introduce',
  description:
    'Finish by saying who you are and what you do, in fixed words. Only when that is all they ask ("who are you?", "what can you do?", "are you a bot?").',
  input: z.object({}),
  surfaces: ['chat'],
});

// Asks one question when the request is unclear, then waits for the answer. It is offered once
// per run, so it can't keep asking.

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
