import { z } from 'zod';

// The browser's own speech, spoken and heard. Its recognition API isn't in TypeScript's types.

interface Recognition {
  lang: string;
  interimResults: boolean;
  onstart(): void;
  onresult(event: unknown): void;
  onerror(event: unknown): void;
  onend(): void;
  start(): void;
  abort(): void;
}

type Recognizer = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: Recognizer;
    webkitSpeechRecognition?: Recognizer;
  }
}

const Result = z.object({
  results: z.object({
    0: z.object({ isFinal: z.boolean(), 0: z.object({ transcript: z.string() }) }),
  }),
});
const Failure = z.object({ error: z.string() });

const LANGUAGE = 'en-US';
const SPEAK_WITHIN_MS = 10_000;
const ANSWER_WITHIN_MS = 20_000;

const UNHEARD = 'I didn’t catch that. Try again or type your answer.';
const UNAVAILABLE = 'Voice is unavailable. You can finish by typing.';
const BLOCKED = 'Microphone access was blocked. Allow it in your browser or type instead.';

const PROBLEMS: Record<string, string> = {
  'no-speech': UNHEARD,
  'not-allowed': BLOCKED,
  'service-not-allowed': BLOCKED,
};

export type Phase = 'speaking' | 'starting' | 'listening';

interface Turn {
  prompt: string;
  phase(value: Phase): void;
  preview(text: string): void;
  answer(text: string): void;
  fail(message: string): void;
}

const recognizer = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;

export const supported = (): boolean => recognizer() !== undefined;

/**
 * Asks one question aloud, then hears one answer. Returns how to stop: browser events that
 * arrive after that are ignored.
 */
export function ask(turn: Turn): () => void {
  const Recognizer = recognizer();
  let active = true;
  let speaking = false;
  let recognition: Recognition | undefined;
  let timer: number | undefined;

  function stop() {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    if (speaking) window.speechSynthesis.cancel();
    recognition?.abort();
  }

  function fail(message: string) {
    if (!active) return;
    stop();
    turn.fail(message);
  }

  function failAfter(ms: number, message: string) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fail(message), ms);
  }

  function speak() {
    turn.phase('speaking');
    const prompt = new SpeechSynthesisUtterance(turn.prompt);
    prompt.lang = LANGUAGE;
    prompt.onend = listen;
    prompt.onerror = listen;
    speaking = true;
    failAfter(SPEAK_WITHIN_MS, UNAVAILABLE);
    window.speechSynthesis.speak(prompt);
  }

  function listen() {
    if (!active || recognition !== undefined) return;
    speaking = false;
    if (Recognizer === undefined) return fail(UNAVAILABLE);
    turn.phase('starting');
    failAfter(ANSWER_WITHIN_MS, UNHEARD);
    try {
      recognition = hear(new Recognizer());
      recognition.start();
    } catch {
      fail(UNAVAILABLE);
    }
  }

  function hear(microphone: Recognition): Recognition {
    let answer = '';
    microphone.lang = LANGUAGE;
    microphone.interimResults = true;
    microphone.onstart = () => {
      if (active) turn.phase('listening');
    };
    microphone.onresult = (event) => {
      if (!active) return;
      const result = Result.safeParse(event);
      if (!result.success) return fail(UNHEARD);
      const { isFinal, 0: best } = result.data.results[0];
      turn.preview(best.transcript);
      if (isFinal) answer = best.transcript;
    };
    microphone.onerror = (event) => {
      const code = Failure.safeParse(event).data?.error ?? '';
      fail(PROBLEMS[code] ?? UNAVAILABLE);
    };
    microphone.onend = () => {
      if (!active) return;
      if (answer === '') return fail(UNHEARD);
      active = false;
      window.clearTimeout(timer);
      turn.answer(answer);
    };
    return microphone;
  }

  const canSpeak = window.speechSynthesis && window.SpeechSynthesisUtterance;
  if (Recognizer === undefined || !canSpeak) {
    listen();
    return stop;
  }
  try {
    speak();
  } catch {
    listen();
  }
  return stop;
}
