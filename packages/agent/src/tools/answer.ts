import { AnswerInput } from '../loop/check.ts';
import { defineTerminalTool } from './kit.ts';

export const answerTool = defineTerminalTool({
  name: 'answer',
  description:
    'Finish: give the answer with a citation for each fact, or abstain when nothing found answers it.',
  input: AnswerInput,
  surfaces: ['chat', 'email'],
});
