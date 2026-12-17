import { assistantFields } from '@web/common/utils/assistant-form.ts';
import { expect, it } from 'vitest';

it('reads the assistant fields separately from the founder and company names', () => {
  const form = new FormData();
  form.set('assistantName', 'Eara');
  form.set('assistantRole', 'Coordinator');
  form.set('yourName', 'Alex');
  form.set('name', 'Nova');
  form.set('role', 'Assistant');
  form.set('language', 'en');
  form.set('timezone', 'Europe/Paris');
  form.set('briefingHour', 'none');
  expect(assistantFields(form, 'hire')).toEqual({
    name: 'Eara',
    role: 'Coordinator',
    languages: ['en'],
    timezone: 'Europe/Paris',
    briefingHour: null,
  });
  form.set('briefingHour', '8');
  expect(assistantFields(form, 'settings')).toEqual({
    name: 'Nova',
    role: 'Assistant',
    languages: ['en'],
    timezone: 'Europe/Paris',
    briefingHour: 8,
  });
});
