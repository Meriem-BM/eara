'use client';

import { useState } from 'react';
import { Button } from './button.tsx';

const COPIED_MS = 1_600;

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <Button type="button" size="small" variant="line" onClick={copy}>
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}
