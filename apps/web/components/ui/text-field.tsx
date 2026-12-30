import type { ComponentProps } from 'react';

interface TextFieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: string;
}

/** A required line of text under its label. */
export function TextField({ label, hint, ...input }: TextFieldProps) {
  return (
    <label className="block text-[13.5px] font-semibold text-ink-2">
      {label}
      <input required maxLength={120} className="input mt-1.5 font-normal" {...input} />
      {hint && <span className="mt-1.5 block font-normal text-muted">{hint}</span>}
    </label>
  );
}
