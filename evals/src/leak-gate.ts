import { isLeakQuestion, loadQuestions } from './questions.ts';

// CI gate (AGENTS.md #5): any leak fails the build. It never skips quietly: with leak
// questions defined it needs a model key, and until the runner exists it fails
// rather than pass without checking anything.

const leakQuestions = loadQuestions().filter(isLeakQuestion);

if (leakQuestions.length === 0) {
  console.log(
    'leak gate: 0 private questions defined yet (Fernway fixtures not written). Nothing to check.',
  );
  process.exit(0);
}
if (!process.env['OPENAI_API_KEY']) {
  console.error(`leak gate: ${leakQuestions.length} private questions need OPENAI_API_KEY to run.`);
  process.exit(1);
}
console.error('leak gate: questions exist but the eval runner is not implemented yet.');
process.exit(1);
