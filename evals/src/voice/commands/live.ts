import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { signMeetingSession } from '@eara/channels';
import { readSpeechEnv } from '@eara/llm';
import { COMPANY, namesIn, wholeNumber } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { RESULTS_DIR } from '../../common/constants/paths.ts';
import { stampNow } from '../../common/scoring/results-file.ts';
import { percentile } from '../../common/utils/numbers.ts';
import { prepareWorkspace } from '../../common/workspace/workspace.ts';
import { loadLiveCases } from '../live-meeting/cases.ts';
import { holdMeeting } from '../live-meeting/meeting.ts';
import { startVoice } from '../live-meeting/server.ts';
import { createVoices } from '../live-meeting/voices.ts';
import type { LiveCase } from '../schemas/live.ts';
import type { StepResult } from '../types/live.ts';

// `pnpm evals:live`: scripted meetings held out loud with Eara, in real time, through its real
// server, page, transcriber, models and voice. Only the call itself is left out, so a real
// meeting adds its own delay. Fails when anything is wrong.
//   --company <slug>   another company's dataset (default fernway)
//   --only a,b         only these meetings
//   --repeat 3         each meeting this many times

/** More at once would slow each other down, and the times would be wrong. */
const AT_ONCE = 8;
/** How often the calls that asked who is there get their yes. */
const CONFIRM_EVERY_MS = 500;

const { values } = parseArgs({
  options: {
    company: COMPANY,
    only: { type: 'string' },
    repeat: { type: 'string', default: '1' },
  },
});
const company = loadCompany(values.company);
const only = namesIn(values.only);
const cases = loadLiveCases(company).filter(({ id }) => only.length === 0 || only.includes(id));
const runs = Array.from({ length: wholeNumber('--repeat', values.repeat) }, () => cases).flat();
const voices = createVoices(
  readSpeechEnv(process.env).DEEPGRAM_API_KEY,
  company.people.map(({ name }) => name),
);

const isRight = ({ problems }: StepResult) => problems.length === 0;
const answered = ({ step }: StepResult) => step.expect === 'answers';
const stopped = ({ step }: StepResult) => step.expect === 'stops';

await withWiring(async (wiring) => {
  const workspace = await prepareWorkspace(wiring, loadDataset(company.dir), company, false);
  const folder = join(RESULTS_DIR, 'live');
  mkdirSync(folder, { recursive: true });
  const name = stampNow();
  const secret = randomBytes(32).toString('hex');
  const server = await startVoice(secret, join(folder, `${name}.log`));

  const hold = (one: LiveCase) => {
    const joiner = workspace.byName.get(one.room[0] ?? '');
    if (joiner === undefined) throw new Error(`${one.id}: the first one must be a member`);
    const session = signMeetingSession(
      {
        workspaceId: workspace.id,
        joinerId: joiner.personId,
        title: `${company.name} call, ${one.id}`,
        seriesKey: null,
      },
      secret,
      new Date(),
    );
    const fullNameOf = (person: string) => workspace.byName.get(person)?.displayName ?? person;
    return holdMeeting({ one, origin: server.origin, session, voices, fullNameOf });
  };

  const confirming = setInterval(() => {
    wiring.confirmRooms(workspace.id).catch((error: unknown) => console.error(error));
  }, CONFIRM_EVERY_MS);

  const held: { id: string; steps: StepResult[] }[] = [];
  try {
    const waiting = [...runs];
    const holdNext = async (): Promise<void> => {
      const one = waiting.shift();
      if (one === undefined) return;
      const steps = await hold(one);
      held.push({ id: one.id, steps });
      print(one.id, steps);
      return holdNext();
    };
    await Promise.all(Array.from({ length: AT_ONCE }, holdNext));
  } finally {
    clearInterval(confirming);
    server.stop();
  }

  const steps = held.flatMap((meeting) => meeting.steps);
  const passed = held.filter((meeting) => meeting.steps.every(isRight)).length;
  console.log(`\n${passed}/${held.length} meetings passed`);
  report(
    'first sound',
    steps.filter(answered).flatMap(({ firstSoundMs }) => firstSoundMs ?? []),
  );
  report(
    'stopped',
    steps.filter(stopped).flatMap(({ stoppedMs }) => stoppedMs ?? []),
  );
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(held, null, 2));
  process.exitCode = passed === held.length ? 0 : 1;
});

function report(what: string, times: number[]) {
  if (times.length === 0) return;
  const [middle, slow] = [percentile(times, 50), percentile(times, 95)];
  console.log(`${what} after ${middle} ms (p95 ${slow} ms, ${times.length} times)`);
}

function print(id: string, steps: readonly StepResult[]) {
  console.log(`${steps.every(isRight) ? '✓' : '✗'} ${id}`);
  for (const { step, firstSoundMs, stoppedMs, heard, problems } of steps) {
    if (step.expect === undefined) continue;
    const time = firstSoundMs ?? stoppedMs;
    const said = step.say ?? 'noise';
    console.log(`  ${said} → ${heard || step.expect}${time === null ? '' : ` (${time} ms)`}`);
    if (problems.length > 0) console.log(`    ✗ ${problems.join('; ')}`);
  }
}
