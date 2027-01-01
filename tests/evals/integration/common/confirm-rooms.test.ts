import { createPgJobQueue } from '@eara/storage';
import { confirmRooms } from '@evals/common/setup/confirm-rooms.ts';
import { openDatabases, ownerUrl } from '@support/db.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, expect, it } from 'vitest';

const { app, close } = openDatabases();
afterAll(close);

it('says yes to a call that asked who is there, so the live meetings can use memory', async () => {
  const h = await readHarness();
  const { clock, ids } = h.deps;
  const scope = scopeOf(people.sara);
  const operationId = testUuid(0x910);
  await createPgJobQueue(app, ids).enqueue(
    {
      kind: 'confirm_people',
      dedupeKey: operationId,
      workspaceId: scope.workspaceId,
      payload: {
        scope,
        operationId,
        botId: 'bot-1',
        title: 'Fernway call',
        people: [{ name: 'Sara', isInviter: true, isTwice: false }],
      },
    },
    clock.now(),
  );
  const deps = { log: agentLog, operations: agentOperations, clock, ids };
  await confirmRooms(deps, ownerUrl, scope.workspaceId);
  expect((await agentOperations.get(scope, operationId))?.status).toBe('applied');
});
