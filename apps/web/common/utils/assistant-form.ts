import { textOf } from './form.ts';
import { readBriefingHour } from './time.ts';

export function assistantFields(form: FormData) {
  return {
    name: textOf(form, 'name'),
    role: textOf(form, 'role'),
    languages: [textOf(form, 'language')],
    timezone: textOf(form, 'timezone'),
    briefingHour: readBriefingHour(textOf(form, 'briefingHour')),
  };
}
