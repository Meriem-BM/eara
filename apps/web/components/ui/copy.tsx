'use client';

import { useState } from 'react';
import { withoutScheme } from '@web/common/utils/url.ts';
import { Button } from './button.tsx';

const SHOWN_MS = 1_600;
const LABELS = { idle: 'Copy', copied: 'Copied', failed: "Couldn't copy" } as const;

function useCopy(text: string) {
  const [state, setState] = useState<keyof typeof LABELS>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      // The browser may not allow it, or not have it at all.
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), SHOWN_MS);
  }

  return { state, label: LABELS[state], copy };
}

export function CopyButton({ text }: { text: string }) {
  const { label, copy } = useCopy(text);
  return (
    <Button type="button" size="small" variant="line" onClick={copy}>
      {label}
    </Button>
  );
}

/** A link or an address in a box of its own, with its button. */
export function CopyField({ text }: { text: string }) {
  const { state, label, copy } = useCopy(text);
  return (
    <div className="flex items-center gap-2 rounded-[18px] bg-surface p-1.5 pl-4 shadow-soft">
      <span className="min-w-0 flex-1 truncate text-[15px] text-muted">{withoutScheme(text)}</span>
      <button
        type="button"
        className={`btn h-11 rounded-[13px] px-5 ${state === 'copied' ? 'bg-mint text-mint-ink' : 'btn-ink'}`}
        onClick={copy}
      >
        {label}
      </button>
    </div>
  );
}
