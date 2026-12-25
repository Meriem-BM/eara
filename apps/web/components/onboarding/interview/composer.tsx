import type { KeyboardEvent } from 'react';
import { MicIcon, SendIcon } from '@web/components/icon-components/icons.tsx';
import type { useDictation } from '@web/hooks/useDictation.ts';

const ROUND = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition';

interface ComposerProps {
  draft: string;
  setDraft(text: string): void;
  pending: boolean;
  voice: ReturnType<typeof useDictation>;
}

/** The answer box, written or dictated. It grows with the answer. */
export function Composer({ draft, setDraft, pending, voice }: ComposerProps) {
  const { available, listening } = voice;

  function type(text: string) {
    voice.stop();
    setDraft(text);
  }

  function toggleVoice() {
    if (listening) return voice.stop();
    const before = draft.trim() === '' ? '' : `${draft.trim()} `;
    voice.start((heard) => setDraft(before + heard));
  }

  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms a word in languages typed with an input method.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!pending) event.currentTarget.form?.requestSubmit();
  }

  return (
    <div className="mt-5.5 flex items-end gap-1.5 rounded-[26px] bg-surface p-1.5 pl-4.5 shadow-[0_0_0_1px_var(--color-track)] focus-within:shadow-[0_0_0_1px_rgba(255,255,255,0.4)]">
      <textarea
        name="text"
        required
        rows={1}
        maxLength={4000}
        // biome-ignore lint/a11y/noAutofocus: the page is this one question, and answering is the only thing to do.
        autoFocus
        value={draft}
        onChange={(event) => type(event.target.value)}
        onKeyDown={sendOnEnter}
        aria-label="Your answer"
        placeholder={
          listening ? 'Listening…' : available ? 'Tell Eara, or say it out loud' : 'Tell Eara'
        }
        className="field-sizing-content max-h-60 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 leading-normal outline-none placeholder:text-muted"
      />
      {available && (
        <button
          type="button"
          aria-label={listening ? 'Stop listening' : 'Answer by voice'}
          onClick={toggleVoice}
          className={`${ROUND} ${
            listening ? 'animate-pulse bg-mint-ink/20 text-mint-ink' : 'hover:bg-white/6'
          }`}
        >
          <MicIcon />
        </button>
      )}
      <button
        type="submit"
        aria-label="Send"
        disabled={pending || draft.trim() === ''}
        className={`${ROUND} bg-ink text-on-ink disabled:cursor-default disabled:opacity-40`}
      >
        <SendIcon />
      </button>
    </div>
  );
}
