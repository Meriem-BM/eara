'use client';

import { useState } from 'react';

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex h-[54px] items-center gap-2 rounded-[18px] bg-surface p-1.5 pl-4 shadow-soft">
      <code className="min-w-0 flex-1 truncate font-mono text-[13.5px] text-ink-2">
        {url.replace(/^https?:\/\//, '')}
      </code>
      <button
        type="button"
        className={`btn h-[42px] px-5 text-[15px] ${copied ? 'bg-mint text-mint-ink' : 'btn-ink'}`}
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
