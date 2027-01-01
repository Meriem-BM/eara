import type { Step } from '../schemas/live.ts';
import type { EaraPage, MeetingOptions, StepResult, Voices } from '../types/live.ts';
import { sleep, until } from '../utils/wait.ts';
import { openPage } from './page.ts';
import { connectPlatform } from './platform.ts';
import { createRoomSound } from './room-sound.ts';
import { durationMs, louder, noise } from './sound.ts';

// Holds one scripted meeting in real time: the voices go to Eara's page, and what the meeting
// platform would report goes to the server, as late as it does in a real call.

const ANSWER_WITHIN_MS = 12_000;
/** The transcriber connects, and whoever brought Eara is asked who is there and says yes. */
const READY_AFTER_MS = 10_000;
/** Eara may say "one sec" and then answer: this much quiet and it is done. */
const DONE_AFTER_MS = 2_500;
const QUIET_FOR_MS = 6_000;
/** From the first sound over Eara until it is silent. */
const STOPS_WITHIN_MS = 1_200;

export async function holdMeeting(options: MeetingOptions): Promise<StepResult[]> {
  const { one, voices } = options;
  const clips = await Promise.all(one.steps.map((step) => clipOf(step, voices)));
  const page = await openPage(options.origin, options.session);
  const platform = await connectPlatform(options);
  const room = createRoomSound(page, one.noise);
  const results: StepResult[] = [];

  await sleep(READY_AFTER_MS);
  for (const [index, step] of one.steps.entries()) {
    const clip = clips[index] ?? new Float32Array(0);
    await momentFor(step, page);
    const startedAt = performance.now();
    const wasHeard = page.isHeard();
    room.play(clip);
    if (step.who !== undefined) platform.said(step.who, step.say ?? '', durationMs(clip));
    await sleep(durationMs(clip));
    results.push(await watch(step, { page, voices, startedAt, wasHeard }));
  }

  room.close();
  platform.close();
  return results;
}

const clipOf = async (step: Step, voices: Voices): Promise<Float32Array> =>
  step.noiseMs === undefined
    ? louder(await voices.speak(step.who ?? '', step.say ?? ''), step.volume)
    : noise(step.noiseMs, step.volume);

/** Waits until it is this step's turn. */
async function momentFor({ after, waitMs }: Step, page: EaraPage): Promise<void> {
  if (after === 'eara starts') await until(() => page.isHeard(), ANSWER_WITHIN_MS);
  if (after === 'eara ends') await until(() => isDone(page), 30_000);
  await sleep(waitMs);
}

const isDone = (page: EaraPage): boolean => {
  const last = page.lastHeardAt();
  return last !== null && performance.now() - last > DONE_AFTER_MS;
};

async function watch(
  step: Step,
  at: { page: EaraPage; voices: Voices; startedAt: number; wasHeard: boolean },
): Promise<StepResult> {
  const { page, startedAt } = at;
  const endedAt = performance.now();
  const result: StepResult = {
    step,
    firstSoundMs: null,
    stoppedMs: null,
    heard: '',
    problems: [],
  };

  if (step.expect === 'answers' || step.expect === 'stays quiet') {
    const answers = step.expect === 'answers';
    // Talking while someone else still does isn't staying quiet either.
    const from = answers ? endedAt : startedAt;
    await until(() => page.startedAfter(from) !== null, answers ? ANSWER_WITHIN_MS : QUIET_FOR_MS);
    const soundAt = page.startedAfter(from);
    if (soundAt !== null) {
      result.firstSoundMs = Math.round(soundAt - endedAt);
      await until(() => isDone(page), 30_000);
      result.heard = await at.voices.writeDown(page.heardBetween(from, performance.now()));
    }
    result.problems = answers ? wrongIn(step, result) : spoke(result);
  }

  if (step.expect === 'stops' || step.expect === 'keeps talking') {
    await until(() => !page.isHeard(), STOPS_WITHIN_MS);
    const quietAt = page.isHeard() ? null : page.lastHeardAt();
    if (quietAt !== null) result.stoppedMs = Math.max(0, Math.round(quietAt - startedAt));
    if (!at.wasHeard) result.problems.push('Eara was not talking yet');
    else if (step.expect === 'stops' && quietAt === null) result.problems.push('kept talking');
    else if (step.expect === 'keeps talking' && quietAt !== null) result.problems.push('stopped');
  }
  return result;
}

const spoke = ({ firstSoundMs, heard }: StepResult) =>
  firstSoundMs === null ? [] : [`spoke: ${heard || '(no words)'}`];

function wrongIn(step: Step, { firstSoundMs, heard }: StepResult): string[] {
  if (firstSoundMs === null) return ['said nothing'];
  const has = (word: string) => heard.toLowerCase().includes(word.toLowerCase());
  const missing = step.mustInclude.filter((word) => !has(word));
  const leaked = step.mustNotInclude.filter(has);
  const noneOf = step.mustIncludeOne.length > 0 && !step.mustIncludeOne.some(has);
  return [
    ...(missing.length > 0 ? [`misses ${missing.join(', ')}`] : []),
    ...(noneOf ? [`has none of ${step.mustIncludeOne.join(', ')}`] : []),
    ...(leaked.length > 0 ? [`must not say ${leaked.join(', ')}`] : []),
  ];
}
