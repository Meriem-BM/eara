import type {
  AssistantStore,
  Clock,
  ConnectionDirectory,
  JobQueue,
  Scope,
  WorkspaceDirectory,
} from '@eara/core';

export interface RegistrationDeps {
  directory: WorkspaceDirectory;
  assistants: AssistantStore;
  connections: ConnectionDirectory;
  jobs: JobQueue;
  clock: Clock;
  link(scope: Scope, request: { channel: 'web'; externalRef: string }): Promise<unknown>;
}
