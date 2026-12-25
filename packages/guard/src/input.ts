import { redactSecrets } from './secrets/defaults.ts';
import type { Redacted, SecretKind } from './secrets/types.ts';
import { stripHidden } from './text/hidden.ts';

/**
 * Text someone wrote, as it may be stored and read: hidden characters out first, so they
 * can't break up a secret, then its secrets.
 */
export const cleanInput = (text: string): Redacted<SecretKind> => redactSecrets(stripHidden(text));
