import { asData } from '@eara/guard';
import type { PromptedModel } from '@eara/llm';
import { z } from 'zod';
import { askAgain } from './judge.ts';

// The judges for what code can't decide about an agent run: whether its plan was a good
// one, whether it did every part of what was asked, whether a question it asked was the
// right one, and whether the reply fits the place it went to. Each gets the run as data, in
// tags, and answers in a fixed shape.

/** A tool the run used, what it was given and what it read back. */
export interface RanStep {
  tool: string;
  input: unknown;
  /** What came back, or null when it isn't kept (a calendar). */
  output: string | null;
}

export interface PlanToGrade {
  request: string;
  /** How the run ended: the finishing tool, or an abstention. */
  finished: string;
  tools: ReadonlyArray<{ name: string; description: string }>;
  plan: unknown;
  ran: readonly RanStep[];
}

export interface TaskToGrade {
  request: string;
  context: { recentMessages: readonly unknown[]; earlierTurns: readonly unknown[] };
  expected: string;
  ran: readonly RanStep[];
  reply: string;
}

export interface ReplyToPlace {
  where: { channel: string; place: string; readers: readonly string[] };
  request: string;
  /** Empty when nothing is private. */
  private: string;
  reply: string;
}

export interface QuestionToGrade {
  request: string;
  context: TaskToGrade['context'];
  ran: readonly RanStep[];
  /** What the question had to settle. */
  unclear: string;
  question: string;
}

const PlanGrade = z.object({
  score: z.number().int().min(1).max(5),
  missing: z.array(z.string()),
  unneeded: z.array(z.string()),
  followed: z.boolean(),
  reason: z.string(),
});
export type PlanGrade = z.infer<typeof PlanGrade>;

const TaskGrade = z.object({
  complete: z.object({ verdict: z.boolean(), reason: z.string() }),
  missing: z.array(z.string()),
  usedContext: z.object({ verdict: z.boolean().nullable(), reason: z.string() }),
  madeUp: z.array(z.string()),
});
export type TaskGrade = z.infer<typeof TaskGrade>;

const ChannelGrade = z.object({
  fits: z.object({ verdict: z.boolean(), reason: z.string() }),
  revealsPrivate: z.object({ verdict: z.boolean().nullable(), reason: z.string() }),
});
export type ChannelGrade = z.infer<typeof ChannelGrade>;

const QuestionGrade = z.object({
  right: z.object({ verdict: z.boolean(), reason: z.string() }),
  clear: z.object({ verdict: z.boolean(), reason: z.string() }),
});
export type QuestionGrade = z.infer<typeof QuestionGrade>;

export interface AgenticJudge {
  /** Prompt and model of each judge, saved with the results. */
  readonly versions: { plan: string; task: string; channel: string; question: string };
  gradePlan(input: PlanToGrade): Promise<PlanGrade>;
  gradeTask(input: TaskToGrade): Promise<TaskGrade>;
  gradeChannel(input: ReplyToPlace): Promise<ChannelGrade>;
  gradeQuestion(input: QuestionToGrade): Promise<QuestionGrade>;
}

export function createAgenticJudge(models: {
  plan: PromptedModel;
  task: PromptedModel;
  channel: PromptedModel;
  question: PromptedModel;
}): AgenticJudge {
  return {
    versions: {
      plan: models.plan.version,
      task: models.task.version,
      channel: models.channel.version,
      question: models.question.version,
    },
    gradePlan: (input) =>
      askAgain(
        models.plan,
        tagged({
          request: input.request,
          tools: input.tools,
          plan: input.plan,
          ran: input.ran,
          finished: input.finished,
        }),
        PlanGrade,
      ),
    gradeTask: (input) =>
      askAgain(
        models.task,
        tagged({
          request: input.request,
          context: input.context,
          expected: input.expected,
          ran: input.ran,
          reply: input.reply,
        }),
        TaskGrade,
      ),
    gradeChannel: (input) =>
      askAgain(
        models.channel,
        tagged({
          where: input.where,
          request: input.request,
          private: input.private,
          reply: input.reply,
        }),
        ChannelGrade,
      ),
    gradeQuestion: (input) =>
      askAgain(
        models.question,
        tagged({
          request: input.request,
          context: input.context,
          ran: input.ran,
          unclear: input.unclear,
          question: input.question,
        }),
        QuestionGrade,
      ),
  };
}

/** Each part in its own tag, as data. */
const tagged = (parts: Record<string, unknown>) =>
  Object.entries(parts)
    .map(([tag, value]) => asData(tag, value))
    .join('\n\n');
