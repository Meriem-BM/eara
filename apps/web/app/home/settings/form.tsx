'use client';

import type { ReactNode } from 'react';
import { useActionState } from 'react';
import { Group, Row, rowButton } from '../../../components/dashboard/parts.tsx';
import { LANGUAGES } from '../../start/questions.ts';
import { type ActionState, saveSettings } from '../actions.ts';

export interface SettingsValues {
  name: string;
  role: string;
  language: string;
  briefingHour: number | null;
  timezone: string;
}

const control =
  'input h-[38px]! w-[240px] max-w-full rounded-[10px]! px-3! text-[14.5px]! font-semibold';
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

function Setting(props: { label: string; detail?: string; children: ReactNode }) {
  return (
    <Row title={props.label} detail={props.detail}>
      {props.children}
    </Row>
  );
}

/** Who the assistant is and when it briefs; the owner edits, everyone else reads. */
export function SettingsForm(props: {
  values: SettingsValues;
  timezones: string[];
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSettings, {
    error: null,
    done: null,
  });
  const { values } = props;
  const disabled = !props.canEdit;
  return (
    <form action={action}>
      <Group title="Assistant">
        <Setting label="Name">
          <input
            name="name"
            required
            maxLength={40}
            defaultValue={values.name}
            disabled={disabled}
            className={control}
            aria-label="Name"
          />
        </Setting>
        <Setting label="Role">
          <input
            name="role"
            required
            maxLength={80}
            defaultValue={values.role}
            disabled={disabled}
            className={control}
            aria-label="Role"
          />
        </Setting>
        <Setting label="Language" detail="It answers in this language unless you write in another">
          <select
            name="language"
            defaultValue={values.language}
            disabled={disabled}
            className={control}
            aria-label="Language"
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </Setting>
      </Group>
      <Group title="Briefing">
        <Setting label="Morning briefing" detail="A short summary of your day, on Telegram">
          <select
            name="briefingHour"
            defaultValue={values.briefingHour === null ? 'none' : String(values.briefingHour)}
            disabled={disabled}
            className={control}
            aria-label="Briefing time"
          >
            <option value="none">Off</option>
            {hours.map((hour) => (
              <option key={hour} value={hour}>
                {hourLabel(hour)}
              </option>
            ))}
          </select>
        </Setting>
        <Setting label="Time zone">
          <select
            name="timezone"
            defaultValue={values.timezone}
            disabled={disabled}
            className={control}
            aria-label="Time zone"
          >
            {props.timezones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </Setting>
      </Group>
      {props.canEdit ? (
        <div className="mt-5 flex items-center gap-3 px-1">
          <button type="submit" className={`${rowButton} btn-ink`} disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </button>
          {state.error && <span className="text-[13.5px] text-rose-ink">{state.error}</span>}
          {state.done && <span className="text-[13.5px] text-mint-ink">{state.done}</span>}
        </div>
      ) : (
        <p className="mt-5 px-1 text-[13.5px] text-faint">
          Only the person who hired the assistant can change these.
        </p>
      )}
    </form>
  );
}
