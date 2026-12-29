import { INTERVIEW } from './constants/questions.ts';
import { firstQuestion } from './interview.ts';
import type { InterviewView } from './types/interview.ts';

/**
 * What Eara says when someone first opens a private chat with it. Until the interview is finished
 * it has nothing to answer from, so the owner is sent there.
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
