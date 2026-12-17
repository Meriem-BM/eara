'use client';

import { useState } from 'react';
import { withoutScheme } from '@web/common/utils/url.ts';

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  return (
    <div className="flex h-13.5 items-center gap-2 rounded-[18px] bg-surface p-1.5 pl-4 shadow-soft">
      <code className="min-w-0 flex-1 truncate font-mono text-[13.5px] text-ink-2">
        {withoutScheme(url)}
      </code>
      <button
        type="button"
        className={`btn h-10.5 px-5 text-[15px] ${copied ? 'bg-mint text-mint-ink' : 'btn-ink'}`}
        onClick={copy}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
