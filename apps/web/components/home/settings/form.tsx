'use client';

import { useActionState } from 'react';
import type { AssistantView } from '@eara/core';
import { saveSettings } from '@web/app/home/settings/actions.ts';
import { IDLE } from '@web/common/constants/form.ts';
import { LANGUAGES } from '@web/common/constants/languages.ts';
import { HOURS } from '@web/common/constants/time.ts';
import { hourLabel } from '@web/common/utils/time.ts';
import { Button } from '@web/components/ui/button.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Select, TextInput } from './controls.tsx';

const languages = LANGUAGES.map(({ code, label }) => ({ value: code, label }));
const briefings = [
  { value: 'none', label: 'Off' },
  ...HOURS.map((hour) => ({ value: String(hour), label: hourLabel(hour) })),
];

interface SettingsFormProps {
  assistant: AssistantView;
  timezones: string[];
}

/** The owner edits; everyone else reads. */
export function SettingsForm({ assistant, timezones }: SettingsFormProps) {
  const [state, action, pending] = useActionState(saveSettings, IDLE);
  const { name, role, briefingHour, timezone, canEdit } = assistant;
  const disabled = !canEdit;
  return (
    <form action={action}>
      <Group title="Assistant">
        <Row title="Name">
          <TextInput label="Name" name="name" max={40} value={name} disabled={disabled} />
        </Row>
        <Row title="Role">
          <TextInput label="Role" name="role" max={80} value={role} disabled={disabled} />
        </Row>
        <Row title="Language" detail="It answers in this language unless you write in another">
          <Select
            label="Language"
            name="language"
            options={languages}
            value={assistant.languages[0] ?? 'en'}
            disabled={disabled}
          />
        </Row>
      </Group>
      <Group title="Briefing">
        <Row title="Morning briefing" detail="A short summary of your day, on Telegram">
          <Select
            label="Briefing time"
            name="briefingHour"
            options={briefings}
            value={briefingHour === null ? 'none' : String(briefingHour)}
            disabled={disabled}
          />
        </Row>
        <Row title="Time zone">
          <Select
            label="Time zone"
            name="timezone"
            options={timezones.map((zone) => ({ value: zone, label: zone }))}
            value={timezone}
            disabled={disabled}
          />
        </Row>
      </Group>
      {canEdit ? (
        <div className="mt-5 flex items-center gap-3 px-1">
          <Button size="small" disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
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
