import { Lock } from 'lucide-react';

/** The promise about private conversations, wherever someone may wonder. */
export function PrivateNote({ children }: { children: string }) {
  return (
    <p className="mt-3.5 flex gap-2.5 text-[14px] leading-[1.45] text-muted">
      <Lock className="mt-0.5 size-4.5 shrink-0 text-mint-ink" strokeWidth={1.7} aria-hidden />
      {children}
    </p>
  );
}
