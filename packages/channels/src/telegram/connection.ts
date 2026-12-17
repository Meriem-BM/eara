import type { Connection, Scope } from '@eara/core';

/** A linked chat speaks for the member who linked it. */
export const ownerScope = (connection: Connection): Scope => ({
  workspaceId: connection.workspaceId,
  personId: connection.ownerId,
});
