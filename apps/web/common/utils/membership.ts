import type { Memberships } from '@eara/core';

/** The company last chosen, while they still belong to it; otherwise their first. */
export const chooseMembership = (memberships: Memberships, chosenId: string | undefined) =>
  memberships.find(({ workspaceId }) => workspaceId === chosenId) ?? memberships[0] ?? null;
