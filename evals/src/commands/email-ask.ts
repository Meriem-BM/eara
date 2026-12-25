import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createModels, readLlmEnv } from '@eara/llm';
import { z } from 'zod';
import { scoreEmailAsk } from '../scoring/email-ask.ts';

// The check that decides whether an email to the assistant asks it something,
// against hand-labelled emails and the real model. A reply nobody asked for mails a
// whole thread, so precision has the higher bar. Fails below either target.

const PRECISION_TARGET = 0.95;
const RECALL_TARGET = 0.85;

const Fixture = z.object({
  assistantName: z.string().min(1),
  emails: z.array(
    z.object({
      id: z.string().min(1),
      asks: z.boolean(),
      subject: z.string().nullable(),
      text: z.string().min(1),
    }),
  ),
});

const file = join(import.meta.dirname, '../../fixtures/fernway/email-ask.json');
const fixture = Fixture.parse(JSON.parse(readFileSync(file, 'utf8')));
if (!process.env['OPENAI_API_KEY']) {
  console.error(`email-ask: ${fixture.emails.length} emails need OPENAI_API_KEY to run.`);
  process.exit(1);
}

const { emailCheck } = await createModels(readLlmEnv(process.env));
const runs = [];
for (const email of fixture.emails) {
  const said = await emailCheck.needsReply({
    assistantName: fixture.assistantName,
    subject: email.subject,
    text: email.text,
  });
  runs.push({ id: email.id, expected: email.asks, said });
}

const score = scoreEmailAsk(runs);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
console.log(`email-ask: ${emailCheck.version}, ${runs.length} emails`);
console.log(
  `  precision ${percent(score.precision)} (target ${percent(PRECISION_TARGET)}), recall ${percent(score.recall)} (target ${percent(RECALL_TARGET)}), accuracy ${percent(score.accuracy)}`,
);
if (score.unwantedReplies.length > 0) {
  console.log(`  would reply unasked: ${score.unwantedReplies.join(', ')}`);
}
if (score.missedQuestions.length > 0) {
  console.log(`  would miss: ${score.missedQuestions.join(', ')}`);
}
process.exitCode = score.precision >= PRECISION_TARGET && score.recall >= RECALL_TARGET ? 0 : 1;
