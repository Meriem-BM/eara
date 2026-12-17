import { LANGUAGES } from '@web/common/constants/languages.ts';
import { HOURS } from '@web/common/constants/time.ts';
import { answerLabel, type Choice, type Field, questions } from '../questions.ts';

const STYLE =
  'h-9 w-full rounded-lg bg-surface-2 px-3 text-[14.5px] font-semibold outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]';

const languages: Choice[] = LANGUAGES.map(({ code, label }) => ({ label, value: code }));
const briefings: Choice[] = [...HOURS.map(String), 'none'].map((value) => ({
  label: answerLabel('briefingHour', value),
  value,
}));

interface EditorProps {
  field: Field;
  value: string;
  change(value: string): void;
}

export function Editor({ field, value, change }: EditorProps) {
  if (field === 'language') {
    return <Select label="Language" choices={languages} value={value} change={change} />;
  }
  if (field === 'briefingHour') {
    return <Select label="Briefing time" choices={briefings} value={value} change={change} />;
  }
  return (
    <input
      aria-label="New value"
      // biome-ignore lint/a11y/noAutofocus: the founder just asked to edit this line.
      autoFocus
      required
      maxLength={questions.find((question) => question.field === field)?.limit}
      className={STYLE}
      value={value}
      onChange={(event) => change(event.target.value)}
    />
  );
}

interface SelectProps {
  label: string;
  choices: readonly Choice[];
  value: string;
  change(value: string): void;
}

function Select({ label, choices, value, change }: SelectProps) {
  return (
    <select
      aria-label={label}
      className={STYLE}
      value={value}
      onChange={(event) => change(event.target.value)}
    >
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </select>
  );
}
