import type { PromptedModel } from '@eara/llm';
import { tagged } from '../../common/utils/tagged.ts';
import { ChannelGrade, PlanGrade, QuestionGrade, TaskGrade } from '../schemas/agent.ts';
import type { AgenticJudge } from '../types/agent.ts';
import { askAgain } from '../utils/ask-again.ts';

// The judges of an agent run, for what code can't decide: its plan, whether it did the task, how the
// reply fits its place, and whether a question it asked was the right one.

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
    gradePlan: (input) => askAgain(models.plan, tagged(input), PlanGrade),
    gradeTask: (input) => askAgain(models.task, tagged(input), TaskGrade),
    gradeChannel: (input) => askAgain(models.channel, tagged(input), ChannelGrade),
    gradeQuestion: (input) => askAgain(models.question, tagged(input), QuestionGrade),
  };
}
