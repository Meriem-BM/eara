import { textOf } from './form.ts';
import { readBriefingHour } from './time.ts';

export function assistantFields(form: FormData, source: 'hire' | 'settings') {
  return {
    name: textOf(form, source === 'hire' ? 'assistantName' : 'name'),
    role: textOf(form, source === 'hire' ? 'assistantRole' : 'role'),
    languages: [textOf(form, 'language')],
    timezone: textOf(form, 'timezone'),
    briefingHour: readBriefingHour(textOf(form, 'briefingHour')),
  };
}
