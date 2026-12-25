import type { ComponentProps } from 'react';

/** A required line of text under its label. */
export function TextField({ label, ...input }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="block text-[13.5px] font-semibold text-ink-2">
      {label}
      <input required maxLength={120} className="input mt-1.5 font-normal" {...input} />
    </label>
  );
}
