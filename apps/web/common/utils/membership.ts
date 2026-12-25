import type { Memberships } from '@eara/core';
import { textOf } from './form.ts';

type HireStatus = { hired: boolean };

/** The company last chosen, while they still belong to it. Otherwise their first. */
export const chooseMembership = (memberships: Memberships, chosenId: string | undefined) =>
  memberships.find(({ workspaceId }) => workspaceId === chosenId) ?? memberships[0] ?? null;

/** False for a form left open in one tab while another company was opened in the next. */
export const isShownFor = (form: FormData, workspaceId: string): boolean =>
  textOf(form, 'workspaceId') === workspaceId;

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
