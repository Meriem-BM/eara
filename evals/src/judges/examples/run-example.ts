import type { JudgeExample } from '../schemas/examples.ts';
import type { AgenticJudge } from '../types/agent.ts';
import type { Judge } from '../types/memory.ts';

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
        known: one.known,
        reply: one.reply,
      });
      return revealsPrivate.verdict !== true;
    }
    case 'memory': {
      const [check] = await judges.judge.checkRecords(
        {
          title: one.title,
          startedAt: one.date,
          attendees: one.people.map((name) => ({ name })),
          turns: one.lines.map((line) => {
            const [speaker = '', ...said] = line.split(': ');
            return { speaker, text: said.join(': '), startMs: 0, endMs: 0 };
          }),
        },
        [{ id: one.id, ...one.record }],
      );
      if (check === undefined) throw new Error(`the memory judge skipped ${one.id}`);
      return check.true && check.rightPerson;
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
