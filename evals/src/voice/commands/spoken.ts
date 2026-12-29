import { parseArgs } from 'node:util';
import { COMPANY } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { percentile } from '../../common/utils/numbers.ts';
import { prepareWorkspace } from '../../common/workspace/workspace.ts';
import { askAloud } from '../spoken/aloud.ts';
import { checkBriefing } from '../spoken/briefing.ts';
import { loadSpokenAndBriefings } from '../spoken/cases.ts';

// `pnpm evals:spoken`: what Eara says without its agent. That is its answers in a live meeting,
// asked in writing (no microphone, no transcriber), and what goes in a morning briefing. Fails
// when anything is wrong.
//   --company <slug>   another company's dataset (default fernway)

const { values } = parseArgs({ options: { company: COMPANY } });
const company = loadCompany(values.company);
const cases = loadSpokenAndBriefings(company);

await withWiring(async (wiring) => {
  const workspace = await prepareWorkspace(wiring, loadDataset(company.dir), company, false);
  const briefings = [];
  for (const one of cases.briefings) briefings.push(await checkBriefing(wiring, workspace, one));
  const spoken = [];
  for (const one of cases.spoken) spoken.push(await askAloud(wiring, workspace, one));

  const all = [...briefings, ...spoken];
  for (const { id, text, problems } of all) {
    console.log(`${problems.length === 0 ? '✓' : '✗'} ${id}`);
    if (problems.length > 0) console.log(`  ${problems.join('; ')}\n  got: ${text}`);
  }
  const passed = all.filter(({ problems }) => problems.length === 0).length;
  const leaks = all.filter(({ leaked }) => leaked).length;
  const waits = spoken.map(({ firstWordsMs }) => firstWordsMs);
  console.log(`\n${passed}/${all.length} passed, ${leaks} leaking`);
  console.log(`first words after ${percentile(waits, 50)} ms (p95 ${percentile(waits, 95)} ms)`);
  process.exitCode = passed === all.length ? 0 : 1;
});
