import { useState } from 'react';
import { type Answers, answerLabel, type Field } from '../questions.ts';
import { Editor } from './editor.tsx';

const ROWS: readonly { field: Field; label: string }[] = [
  { field: 'assistantName', label: 'Name' },
  { field: 'assistantRole', label: 'Role' },
  { field: 'companyName', label: 'Company' },
  { field: 'yourName', label: 'Works for' },
  { field: 'language', label: 'Language' },
  { field: 'briefingHour', label: 'Briefing' },
];

interface SummaryProps {
  answers: Answers;
  timezone: string;
  change(field: Field, value: string): void;
}

/** Every answer on one card, each editable in place. */
export function Summary({ answers, timezone, change }: SummaryProps) {
  const [editing, setEditing] = useState<Field | null>(null);
  return (
    <div className="animate-msg-in overflow-hidden rounded-[20px] bg-surface shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
      <dl className="divide-y divide-line">
        {ROWS.map(({ field, label }) => {
          const value = answers[field];
          const open = editing === field;
          return (
            <div key={field} className="flex min-h-12 items-center gap-3 px-4.5 py-1.5">
              <dt className="w-23 shrink-0 text-[14.5px] text-muted">{label}</dt>
              <dd className="min-w-0 flex-1 text-[14.5px] font-semibold">
                {open ? (
                  <Editor field={field} value={value} change={(next) => change(field, next)} />
                ) : (
                  <span className="block truncate">
                    {answerLabel(field, value)}
                    {field === 'briefingHour' && value !== 'none' && (
                      <span className="font-normal text-muted"> · {timezone}</span>
                    )}
                  </span>
                )}
              </dd>
              <button
                type="button"
                onClick={() => setEditing(open ? null : field)}
                className="shrink-0 rounded-full px-2.5 py-1 text-[13px] text-faint transition hover:bg-white/6 hover:text-ink"
              >
                {open ? 'Done' : 'Edit'}
              </button>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
