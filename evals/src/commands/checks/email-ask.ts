import { createModels, readLlmEnv } from '@eara/llm';
import { loadEmailAsk } from '../../datasets/checks.ts';
import { reportBinary, scoreBinary } from '../../scoring/binary-classification.ts';
import { requireModelKey } from '../common/model-key.ts';

// `pnpm evals:email-ask`: the check that decides whether an email to the assistant asks it
// something, against hand-labelled emails and the real model. A reply nobody asked for mails a
// whole thread, so precision has the higher bar. Fails below either target.

const { assistantName, emails } = loadEmailAsk();
requireModelKey(`email-ask: ${emails.length} emails`);

const { emailCheck } = await createModels(readLlmEnv(process.env));
const runs = [];
for (const { id, asks, subject, text } of emails) {
  const said = await emailCheck.needsReply({ assistantName, subject, text });
  runs.push({ id, expected: asks, said });
}

const good = reportBinary(
  `email-ask: ${emailCheck.version}, ${runs.length} emails`,
  scoreBinary(runs),
  { precision: 0.95, recall: 0.85, wrongYes: 'would reply unasked', missedYes: 'would miss' },
);
process.exitCode = good ? 0 : 1;
