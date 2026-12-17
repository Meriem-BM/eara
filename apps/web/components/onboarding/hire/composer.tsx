import { MicIcon, SendIcon } from '@web/components/icon-components/hire-icons.tsx';
import type { Question } from './questions.ts';

const PLACEHOLDERS: Record<Question['kind'], string> = {
  text: 'Type your answer…',
  language: 'Or type the language…',
  hour: 'Or type a time, like 8am…',
};

interface ComposerProps {
  question: Question;
  draft: string;
  setDraft(text: string): void;
  send(): void;
  /** Null when the browser can't listen. */
  speak: (() => void) | null;
}

export function Composer({ question, draft, setDraft, send, speak }: ComposerProps) {
  return (
    <form
      className="mt-3.5 flex items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)] focus-within:shadow-white/30"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: the page is this one question; answering is the only thing to do.
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={question.limit}
        aria-label="Your answer"
        placeholder={PLACEHOLDERS[question.kind]}
        className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
      />
      {speak && (
        <button
          type="button"
          aria-label="Answer by voice"
          onClick={speak}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-white/7 transition hover:bg-white/12"
        >
          <MicIcon />
        </button>
      )}
      <button
        type="submit"
        aria-label="Send"
        disabled={!draft.trim()}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition disabled:opacity-40"
      >
        <SendIcon />
      </button>
    </form>
  );
}
