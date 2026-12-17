import type { Memberships } from '@eara/core';

type HireStatus = { hired: boolean };

/** Only owners need the assistant lookup to decide where to go. */
export async function needsHire(
  membership: Memberships[number] | null,
  getAssistant: (workspaceId: string) => HireStatus | Promise<HireStatus>,
): Promise<boolean> {
  if (membership === null) return true;
  if (membership.role !== 'owner') return false;
  const assistant = await getAssistant(membership.workspaceId);
  return !assistant.hired;
}
