import { Hint } from '@web/components/ui/status.tsx';

/** A channel or an integration this server can't offer yet. */
export function NotSetUp() {
  return <Hint>Not set up on this server</Hint>;
}

/**
 * The row's line under its title: what it does, or, for the owner of a server that
 * lacks settings, which ones to add.
 */
export function detailFor(missing: readonly string[], detail: string): string {
  return missing.length === 0 ? detail : `Add to .env: ${missing.join(', ')}`;
}
