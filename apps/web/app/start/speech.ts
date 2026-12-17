import { z } from 'zod';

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

type Constructor = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  }
}

const Result = z.object({
  results: z.object({
    0: z.object({ isFinal: z.boolean(), 0: z.object({ transcript: z.string() }) }),
  }),
});
const Failure = z.object({ error: z.string() });

export type Phase = 'speaking' | 'starting' | 'listening';

interface Turn {
  prompt: string;
  phase(value: Phase): void;
  preview(text: string): void;
  answer(text: string): void;
  fail(message: string): void;
}

export function supported() {
  return Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);
}

/** One spoken prompt, then one answer. Late browser events must never advance a cancelled turn. */
export function ask(turn: Turn) {
  const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  let active = true;
  let speaking = false;
  let recognition: Recognition | undefined;
  let timer: number | undefined;
  const quiet = 'I didn’t catch that. Try again or type your answer.';
  const unavailable = 'Voice is unavailable. You can finish by typing.';

  function cancel() {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    if (speaking) window.speechSynthesis.cancel();
    recognition?.abort();
  }

  function fail(message: string) {
    if (!active) return;
    cancel();
    turn.fail(message);
  }

  function listen() {
    if (!active || recognition) return;
    window.clearTimeout(timer);
    speaking = false;
    if (!Recognizer) return fail(unavailable);
    turn.phase('starting');
    let answer = '';
    try {
      recognition = new Recognizer();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (active) turn.phase('listening');
      };
      recognition.onresult = (event) => {
        if (!active) return;
        const result = Result.safeParse(event);
        if (!result.success) return fail(quiet);
        const first = result.data.results[0];
        turn.preview(first[0].transcript);
        if (first.isFinal) answer = first[0].transcript;
      };
      recognition.onerror = (event) => {
        const code = Failure.safeParse(event).data?.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          fail('Microphone access was blocked. Allow it in your browser or type instead.');
        } else {
          fail(code === 'no-speech' ? quiet : unavailable);
        }
      };
      recognition.onend = () => {
        if (!active) return;
        if (!answer) return fail(quiet);
        active = false;
        window.clearTimeout(timer);
        turn.answer(answer);
      };
      timer = window.setTimeout(() => fail(quiet), 20000);
      recognition.start();
    } catch {
      fail(unavailable);
    }
  }

  if (Recognizer && window.speechSynthesis && window.SpeechSynthesisUtterance) {
    turn.phase('speaking');
    const prompt = new SpeechSynthesisUtterance(turn.prompt);
    prompt.lang = 'en-US';
    prompt.onend = listen;
    prompt.onerror = listen;
    speaking = true;
    timer = window.setTimeout(() => fail(unavailable), 10000);
    try {
      window.speechSynthesis.speak(prompt);
    } catch {
      listen();
    }
  } else {
    listen();
  }
  return cancel;
}
