/**
 * System scope (SPEC §7.3): sees every record in ONE workspace, regardless of
 * audience. Kept out of the core index on purpose: dependency-cruiser only lets
 * `packages/memory/src/write/` (and the storage adapter) import this file, so no
 * read path can reach it. Results must never be returned to a user directly.
 */
export interface SystemTx {
  readonly workspaceId: string;
}

export interface SystemStore {
  withSystemScope<T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>): Promise<T>;
}
