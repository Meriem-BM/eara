import { askWhoIsHere } from '@eara/agent';
import type { AgentLog, AgentOperations, Clock, Ids } from '@eara/core';
import { takeRoomQuestions } from './database/room-questions.ts';

interface ConfirmDeps {
  log: AgentLog;
  operations: AgentOperations;
  clock: Clock;
  ids: Ids;
}

/** Says yes, as whoever brought Eara, to every call that asked who is there. */
export async function confirmRooms(
  deps: ConfirmDeps,
  adminUrl: string,
  workspaceId: string,
): Promise<void> {
  const { operations, clock } = deps;
  for (const { scope, operationId, ...call } of await takeRoomQuestions(adminUrl, workspaceId)) {
    const chat = { channel: 'telegram' as const, channelRef: 'eval', languages: ['en'] };
    await askWhoIsHere(deps, scope, { ...call, ...chat, id: operationId });
    await operations.decide(scope, operationId, 'approved', clock.now());
    await operations.begin(scope, operationId, clock.now());
    await operations.settle(scope, operationId, { status: 'applied', receipt: null }, clock.now());
  }
}
