import {
  type AssistantStore,
  type Clock,
  type ConnectionDirectory,
  type JobQueue,
  JoinBody,
  NewWorkspace,
  type WorkspaceCreated,
  type WorkspaceDirectory,
} from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { UserEnv } from '../../auth/user.ts';
import { logInfo } from '../../common/log.ts';
import { parseJsonBody } from '../../validation/body.ts';
import { interviewRef } from './interview.ts';

export interface WorkspaceDeps {
  directory: WorkspaceDirectory;
  assistants: AssistantStore;
  write: MemoryWriter;
  connections: ConnectionDirectory;
  jobs: JobQueue;
  clock: Clock;
}

/**
 * Before the person is in a workspace: which ones they belong to, sign-up, and
 * joining by invite. Every step is safe to repeat, so a retry after a failure
 * finishes the job instead of doubling it.
 */
export function workspaceRoutes(deps: WorkspaceDeps): Hono<UserEnv> {
  return new Hono<UserEnv>()
    .get('/workspaces', async (c) => c.json(await deps.directory.membershipsOf(c.get('email'))))
    .post('/workspaces', async (c) => {
      const body = await parseJsonBody(c, NewWorkspace);
      const company = await deps.directory.createCompany({
        email: c.get('email'),
        yourName: body.yourName,
        companyName: body.companyName,
      });
      const scope = { workspaceId: company.workspaceId, personId: company.personId };
      // A retry finishes an unfinished setup; a finished one (a stale tab) is left alone.
      if (company.created || !(await deps.assistants.get(scope)).hired) {
        await deps.assistants.update(scope, { ...body.assistant, reportsTo: company.personId });
      }
      const ref = interviewRef(company.workspaceId);
      if ((await deps.connections.findConnection('web', ref)) === null) {
        await deps.write.linkChannel(scope, { channel: 'web', externalRef: ref });
      }
      logInfo('company signed up', { workspaceId: company.workspaceId, created: company.created });
      return c.json({ workspaceId: company.workspaceId } satisfies WorkspaceCreated);
    })
    .post('/join/:code', async (c) => {
      const body = await parseJsonBody(c, JoinBody);
      const now = deps.clock.now();
      const joined = await deps.directory.join(
        c.req.param('code'),
        { email: c.get('email'), yourName: body.yourName },
        now,
      );
      await deps.jobs.enqueue(
        {
          kind: 'share_company_knowledge',
          dedupeKey: `${joined.workspaceId}:${joined.personId}`,
          workspaceId: joined.workspaceId,
          payload: joined,
        },
        now,
      );
      logInfo('member joined', { workspaceId: joined.workspaceId, personId: joined.personId });
      return c.json({ workspaceId: joined.workspaceId } satisfies WorkspaceCreated);
    });
}
