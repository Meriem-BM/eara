import type {
  AssistantStore,
  Clock,
  ConnectionDirectory,
  JobQueue,
  NewWorkspace,
  Scope,
  WorkspaceDirectory,
} from '@eara/core';
import { interviewRef } from './store.ts';

export interface RegistrationDeps {
  directory: WorkspaceDirectory;
  assistants: AssistantStore;
  connections: ConnectionDirectory;
  jobs: JobQueue;
  clock: Clock;
  link(scope: Scope, request: { channel: 'web'; externalRef: string }): Promise<unknown>;
}

/** Every step is safe to repeat: a retry after a failure finishes the job, never doubles it. */
export function createRegistration(deps: RegistrationDeps) {
  async function signUp(email: string, body: NewWorkspace) {
    const company = await deps.directory.createCompany({
      email,
      yourName: body.yourName,
      companyName: body.companyName,
    });
    const scope = { workspaceId: company.workspaceId, personId: company.personId };
    // Retry unfinished setup without replacing a hire from another tab.
    if (company.created || !(await deps.assistants.get(scope)).hired) {
      await deps.assistants.update(scope, { ...body.assistant, reportsTo: company.personId });
    }
    const ref = interviewRef(company.workspaceId);
    if ((await deps.connections.findConnection('web', ref)) === null) {
      await deps.link(scope, { channel: 'web', externalRef: ref });
    }
    return company;
  }

  async function join(code: string, email: string, yourName: string) {
    const now = deps.clock.now();
    const joined = await deps.directory.join(code, { email, yourName }, now);
    await deps.jobs.enqueue(
      {
        kind: 'share_company_knowledge',
        dedupeKey: `${joined.workspaceId}:${joined.personId}`,
        workspaceId: joined.workspaceId,
        payload: joined,
      },
      now,
    );
    return joined;
  }

  return { membershipsOf: deps.directory.membershipsOf, signUp, join };
}
