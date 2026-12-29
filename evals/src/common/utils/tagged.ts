import { asData } from '@eara/guard';

/** A model's message: each part in a tag of its own, as data. */
export const tagged = (parts: object): string =>
  Object.entries(parts)
    .map(([tag, value]) => asData(tag, value))
    .join('\n\n');
