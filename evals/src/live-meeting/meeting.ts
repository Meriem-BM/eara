import type { LiveCase, Step } from './cases.ts';
import { type EaraPage, openPage } from './page.ts';
import { durationMs, FRAME_MS, FRAME_SAMPLES, louder, noise } from './sound.ts';
import type { Voices } from './voices.ts';

// Holds one scripted meeting in real time: the voices go to Eara's page, and what the meeting
// platform would report goes to the server, as late as it does in a real call.

const SPEECH_OFF_LATE_MS = 1_500;
const LINE_LATE_MS = 1_200;

const ANSWER_WITHIN_MS = 12_000;
/** Eara may say "one sec" and then answer: this much quiet and it is done. */
const DONE_AFTER_MS = 2_500;
const QUIET_FOR_MS = 6_000;
/** From the first sound over Eara until it is silent. */
const STOPS_WITHIN_MS = 1_200;

export interface StepResult {
  step: Step;
  /** From the last word of the question to Eara's first sound. */
  firstSoundMs: number | null;
  /** From the first sound over Eara to its silence. */
  stoppedMs: number | null;
  heard: string;
  problems: string[];
}

export interface MeetingOptions {
  one: LiveCase;
  origin: string;
  session: string;
  voices: Voices;
  fullNameOf(name: string): string;
}

export async function holdMeeting(options: MeetingOptions): Promise<StepResult[]> {
  const { one, voices } = options;
  const clips = await Promise.all(one.steps.map((step) => clipOf(step, voices)));
  const page = await openPage(options.origin, options.session);
  const platform = await connectPlatform(options);
  const room = createRoomSound(page, one.noise);
  const results: StepResult[] = [];

  // Joining looks everyone up, and the transcriber connects.
  await sleep(2_000);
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

/** Plays every voice and noise into the page, 20 ms at a time, talking over each other or not. */
function createRoomSound(page: EaraPage, noiseLevel: number) {
  const startedAt = performance.now();
  let sent = 0;
  let playing: { samples: Float32Array; at: number }[] = [];

  const timer = setInterval(() => {
    while (sent * FRAME_MS <= performance.now() - startedAt) {
      const frame = noise(FRAME_MS, noiseLevel);
      for (const clip of playing) {
        for (const [index, sample] of clip.samples
          .subarray(clip.at, clip.at + FRAME_SAMPLES)
          .entries()) {
          frame[index] = (frame[index] ?? 0) + sample;
        }
        clip.at += FRAME_SAMPLES;
      }
      playing = playing.filter(({ samples, at }) => at < samples.length);
      page.hear(frame);
      sent += 1;
    }
  }, FRAME_MS / 2);

  return {
    play: (samples: Float32Array) => {
      playing.push({ samples, at: 0 });
    },
    close: () => clearInterval(timer),
  };
}

/** Recall's side of the meeting: who is there, who talks, and what they said. */
async function connectPlatform({ one, origin, session, fullNameOf }: MeetingOptions) {
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/recall?session=${session}`);
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error('the voice server refused the meeting'));
  });

  const startedAt = Date.now();
  const participantOf = (name: string) => ({
    id: one.room.indexOf(name) + 1,
    // Google Meet gives names, not addresses.
    name: fullNameOf(name),
    email: null,
  });
  const timestamp = () => ({
    absolute: new Date().toISOString(),
    relative: (Date.now() - startedAt) / 1_000,
  });
  const send = (event: string, data: object) =>
    socket.send(JSON.stringify({ event, data: { data } }));
  const presence = (event: string, name: string) =>
    send(`participant_events.${event}`, {
      participant: participantOf(name),
      timestamp: timestamp(),
    });

  for (const name of one.room) presence('join', name);

  return {
    said: (name: string, text: string, ms: number) => {
      const relative = (Date.now() - startedAt) / 1_000;
      setTimeout(() => presence('speech_on', name), one.speechOnLateMs);
      setTimeout(() => presence('speech_off', name), ms + SPEECH_OFF_LATE_MS);
      setTimeout(
        () =>
          send('transcript.data', {
            participant: participantOf(name),
            words: [
              {
                text,
                start_timestamp: { relative },
                end_timestamp: { relative: relative + ms / 1_000 },
              },
            ],
          }),
        ms + LINE_LATE_MS,
      );
    },
    close: () => socket.close(),
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(isTrue: () => boolean, withinMs: number): Promise<void> {
  const giveUpAt = performance.now() + withinMs;
  while (!isTrue() && performance.now() < giveUpAt) await sleep(10);
}
