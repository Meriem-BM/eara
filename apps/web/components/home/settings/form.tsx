'use client';

import type { AssistantView } from '@eara/core';
import { saveSettings } from '@web/app/home/settings/actions.ts';
import { ASSISTANT_NAME } from '@web/common/constants/assistant.ts';
import { LANGUAGES } from '@web/common/constants/languages.ts';
import { HOURS, hourLabel } from '@web/common/utils/time.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';
import { Select, TextInput } from './controls.tsx';

const languages = LANGUAGES.map(({ code, label }) => ({ value: code, label }));
const briefings = [
  { value: 'none', label: 'Off' },
  ...HOURS.map((hour) => ({ value: String(hour), label: hourLabel(hour) })),
];

interface SettingsFormProps {
  workspaceId: string;
  assistant: AssistantView;
  timezones: string[];
}

/** The owner edits. Everyone else reads. */
export function SettingsForm({ workspaceId, assistant, timezones }: SettingsFormProps) {
  const { state, pending, form } = useFormAction(saveSettings);
  const { role, briefingHour, timezone, canEdit } = assistant;
  const disabled = !canEdit;
  return (
    <form {...form}>
      <CompanyField id={workspaceId} />
      <Group title="Assistant">
        <input type="hidden" name="name" value={ASSISTANT_NAME} />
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
