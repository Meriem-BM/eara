import { z } from 'zod';

// The kinds of secret taken out of what people write: only the kind is ever kept.

export const SensitiveKind = z.enum([
  'private_key',
  'api_key',
  'token',
  'card',
  'iban',
  'password',
]);
export type SensitiveKind = z.infer<typeof SensitiveKind>;
