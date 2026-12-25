import { assistantFields } from '@web/common/utils/assistant-form.ts';
import { expect, it } from 'vitest';

it('reads a briefing hour as a number, and "none" as no briefing', () => {
  const form = new FormData();
  form.set('name', 'Eara');
  form.set('role', 'Coordinator');
  form.set('language', 'en');
  form.set('timezone', 'Europe/Paris');
  form.set('briefingHour', 'none');
  expect(assistantFields(form)).toEqual({
    name: 'Eara',
    role: 'Coordinator',
    languages: ['en'],
    timezone: 'Europe/Paris',
    briefingHour: null,
  });
  form.set('briefingHour', '8');
  expect(assistantFields(form).briefingHour).toBe(8);
});
