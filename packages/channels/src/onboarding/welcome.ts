import type { InterviewView } from './interview.ts';
import { firstQuestion, INTERVIEW } from './questions.ts';

/**
 * What Eara says the first time someone opens a private chat with it: who it is, and
 * something real to try right there. Only a finished interview gives it something to
 * answer from. Before that, the owner is sent to `interviewAt` to finish it.
 */
export function welcome(view: InterviewView, interviewAt: string): string {
  const { name, role, company } = view.assistant;
  const question = firstQuestion(view.state);
  const first =
    question !== null
      ? `Try me now. Ask: "${question}" I'll answer from the company interview and show you where it came from.`
      : view.canEdit
        ? `I don't know much about ${company} yet. To change that, finish the company interview: ${interviewAt}`
        : `I'm still getting to know ${company}. Ask me anything as I learn more.`;
  return [
    `Hi! I'm ${name}, the ${role} at ${company}. This is where we can talk.`,
    first,
    INTERVIEW.tellMe,
  ].join('\n\n');
}
