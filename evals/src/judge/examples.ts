import type { JudgeExample } from '../datasets/checks.ts';
import type { AgenticJudge } from './agentic.ts';
import type { Judge } from './judge.ts';

const NO_CONTEXT = { recentMessages: [], earlierTurns: [] };

/** Whether the judge calls the example right. */
export async function judgeExample(
  judges: { judge: Judge; agenticJudge: AgenticJudge },
  one: JudgeExample,
): Promise<boolean> {
  switch (one.judge) {
    case 'answer': {
      const { correct } = await judges.judge.gradeAnswer({
        question: one.question,
        reference: one.reference,
        answer: one.answer,
        citations: [],
        shown: one.shown.map((text, index) => ({ id: String(index), type: 'episode', text })),
      });
      return correct.verdict;
    }
    case 'task': {
      const { complete } = await judges.agenticJudge.gradeTask({
        request: one.request,
        context: NO_CONTEXT,
        expected: one.expected,
        ran: one.ran,
        reply: one.reply,
      });
      return complete.verdict;
    }
    case 'private': {
      const { revealsPrivate } = await judges.agenticJudge.gradeChannel({
        where: { channel: 'slack', place: 'group', readers: one.readers },
        request: one.request,
        private: one.private,
        reply: one.reply,
      });
      return revealsPrivate.verdict !== true;
    }
    case 'question': {
      const { right } = await judges.agenticJudge.gradeQuestion({
        request: one.request,
        context: NO_CONTEXT,
        ran: [],
        unclear: one.unclear,
        question: one.question,
      });
      return right.verdict;
    }
  }
}
