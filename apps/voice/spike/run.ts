import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { speakMp3 } from './deepgram.ts';
import { createMetrics, type Metric } from './metrics.ts';
import { createActorBot, createEaraBot, leave, playClip, status } from './recall.ts';
import { type Actor, LINES, type LineName, SCENARIOS, score, VOICES } from './scenarios.ts';
import { startServer } from './server.ts';
import { createSession } from './session.ts';
import { openTunnel } from './tunnel.ts';

const PORT = 8790;
const meetingUrl = process.argv[2];
if (!meetingUrl?.startsWith('https://meet.google.com/')) {
  console.error(
    'usage: node --conditions=development --env-file=.env apps/voice/spike/run.ts <google meet url>',
  );
  process.exit(1);
}
for (const name of ['RECALL_API_KEY', 'RECALL_REGION', 'DEEPGRAM_API_KEY', 'OPENAI_API_KEY']) {
  if (!process.env[name]) throw new Error(`${name} missing`);
}

const metrics = createMetrics();
const bots: string[] = [];
let cleanup = async () => {};
process.on('SIGINT', () => void cleanup().then(() => process.exit(130)));

const step = (text: string) => console.log(`· ${text}`);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const waitFor = (match: (metric: Metric) => boolean, timeoutMs: number) =>
  new Promise<boolean>((resolve) => {
    const listener = (metric: Metric) => {
      if (!match(metric)) return;
      clearTimeout(timer);
      metrics.events.off('metric', listener);
      resolve(true);
    };
    const timer = setTimeout(() => {
      metrics.events.off('metric', listener);
      resolve(false);
    }, timeoutMs);
    metrics.events.on('metric', listener);
  });

step("making the fake participants' lines");
const clips = new Map<LineName, Buffer>();
for (const [name, [actor, text]] of Object.entries(LINES) as Array<
  [LineName, readonly [Actor, string]]
>) {
  clips.set(name, await speakMp3(text, VOICES[actor]));
}
const silentPath = join(tmpdir(), `eara-silent-${process.pid}.mp3`);
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  'anullsrc=r=16000:cl=mono',
  '-t',
  '0.5',
  '-acodec',
  'libmp3lame',
  silentPath,
]);
const silent = readFileSync(silentPath);

const token = randomBytes(24).toString('base64url');
const session = createSession(metrics);
const server = await startServer(PORT, token, session);
step('opening the tunnel');
const tunnel = await openTunnel(PORT);
const host = new URL(tunnel.url).host;

cleanup = async () => {
  step('leaving the meeting');
  await Promise.all(bots.map(leave));
  session.close();
  tunnel.close();
  server.close();
};

try {
  step('sending Eara and two fake participants (Sara, Omar) to the meeting');
  const eara = await createEaraBot(
    meetingUrl,
    `https://${host}/page/?t=${token}`,
    `wss://${host}/recall/?t=${token}`,
  );
  bots.push(eara);
  const sara = await createActorBot(meetingUrl, 'Sara (test)', silent);
  const omar = await createActorBot(meetingUrl, 'Omar (test)', silent);
  bots.push(sara, omar);
  const actors: Record<Actor, string> = { sara, omar };

  step(
    'waiting for the bots to be in the call: admit "Eara", "Sara (test)" and "Omar (test)" in Meet',
  );
  const inCall = async (id: string) => (await status(id)).startsWith('in_call');
  const deadline = Date.now() + 5 * 60_000;
  while (!(await Promise.all(bots.map(inCall))).every(Boolean)) {
    if (Date.now() > deadline) throw new Error('bots not admitted within 5 minutes');
    await sleep(3000);
  }
  step("in the call; waiting for Eara's page to be ready");
  if (
    !metrics.all.some((m) => m.kind === 'page.ready') &&
    !(await waitFor((m) => m.kind === 'page.ready', 60_000))
  ) {
    throw new Error("Eara's page did not start (see the run log for page.error)");
  }
  await sleep(3000);

  const send = async (line: LineName) => {
    const [actor] = LINES[line];
    const clip = clips.get(line);
    if (clip === undefined) return;
    const sentAt = Date.now();
    await playClip(actors[actor], clip);
    void waitFor((m) => m.kind === 'page.voice' && m.event === 'on', 8000).then((heard) => {
      if (heard) metrics.record('clip.heard', { afterMs: Date.now() - sentAt });
    });
  };
  const say = async (line: LineName) => {
    await send(line);
    // The line as Eara's page hears it: started, then quiet again.
    await waitFor((m) => m.kind === 'page.voice' && m.event === 'on', 8000);
    await waitFor((m) => m.kind === 'page.voice' && m.event === 'off', 15000);
  };
  const play = (line: LineName) => {
    void send(line);
  };

  for (const scenario of SCENARIOS) {
    metrics.setScenario(scenario.name);
    step(`scenario: ${scenario.name}`);
    await scenario.run({ say, play, waitFor, sleep });
    metrics.setScenario('between');
    // Let the floor close before the next one, as a quiet room would.
    await sleep(9000);
  }

  const { rows, facts } = score(metrics);
  const report = [
    '',
    'Targets',
    ...rows.map(
      ([what, target, value, pass]) =>
        `  ${pass ? 'PASS' : 'FAIL'}  ${what}: ${value} (target ${target})`,
    ),
    '',
    'Measured',
    ...Object.entries(facts).map(([what, value]) => `  ${what}: ${value ?? 'not seen'}`),
    '',
    `Run log: ${metrics.file}`,
  ].join('\n');
  console.log(report);
  writeFileSync(metrics.file.replace(/\.jsonl$/, '-summary.txt'), report);

  // Your turn: the fake participants go; Eara stays so a real voice can try it.
  await Promise.all([leave(sara), leave(omar)]);
  metrics.setScenario('you');
  step('your turn: unmute and talk to Eara for 3 minutes (Ctrl-C to stop early)');
  await sleep(3 * 60_000);
} catch (error) {
  console.error('test build stopped:', error instanceof Error ? error.message : error);
} finally {
  await cleanup();
  process.exit(0);
}
