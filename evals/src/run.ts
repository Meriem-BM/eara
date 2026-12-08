import { loadQuestions } from './questions.ts';

// The full runner (ingest fixtures, ask, judge, score against SPEC §9.3) lands
// with the read path. Until then it only validates whatever fixtures exist.
const questions = loadQuestions();
console.log(`evals: ${questions.length} questions loaded; runner not implemented yet.`);
process.exit(questions.length === 0 ? 0 : 1);
