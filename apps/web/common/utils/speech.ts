// The browser's own speech recognition. Its name is still prefixed in some browsers, and
// TypeScript doesn't know its constructor.

interface Microphone {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult(event: Pick<SpeechRecognitionEvent, 'results'>): void;
  onerror(event: Pick<SpeechRecognitionErrorEvent, 'error'>): void;
  onend(): void;
  start(): void;
  abort(): void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => Microphone;
    webkitSpeechRecognition?: new () => Microphone;
  }
}

const UNAVAILABLE = 'Voice isn’t available right now. You can type instead.';
const BLOCKED = 'Microphone access was blocked. Allow it in your browser, or type instead.';

const PROBLEMS: Record<string, string> = {
  'no-speech': 'I didn’t catch that. Try again, or type your answer.',
  'not-allowed': BLOCKED,
  'service-not-allowed': BLOCKED,
};

interface Dictation {
  /** Like "fr". */
  language: string;
  /** Everything said so far, each time there is more of it. */
  heard(text: string): void;
  /** Once, however it ends. The problem, or null when it just stopped. */
  ended(problem: string | null): void;
}

const recognizer = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;

export const canDictate = (): boolean => recognizer() !== undefined;

/** Writes down what is said until it's stopped. Returns how to stop. */
export function dictate({ language, heard, ended }: Dictation): () => void {
  const Recognizer = recognizer();
  if (Recognizer === undefined) {
    ended(UNAVAILABLE);
    return () => {};
  }
  const microphone = new Recognizer();
  let active = true;

  // Browsers send more events after an error or a stop. None of them count.
  function end(problem: string | null) {
    if (!active) return;
    active = false;
    microphone.abort();
    ended(problem);
  }

  microphone.lang = language;
  microphone.continuous = true;
  microphone.interimResults = true;
  microphone.onresult = ({ results }) => {
    if (!active) return;
    const parts = Array.from(results, (result) => result[0]?.transcript ?? '');
    heard(parts.join(' ').replace(/\s+/g, ' ').trim());
  };
  microphone.onerror = ({ error }) => end(PROBLEMS[error] ?? UNAVAILABLE);
  microphone.onend = () => end(null);
  try {
    microphone.start();
  } catch {
    end(UNAVAILABLE);
  }
  return () => end(null);
}
