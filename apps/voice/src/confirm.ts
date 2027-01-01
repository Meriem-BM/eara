import { setTimeout as sleep } from 'node:timers/promises';
import type {
  AgentOperations,
  Clock,
  Ids,
  JobQueue,
  OperationStatus,
  PersonHere,
  Scope,
} from '@eara/core';
import type { MeetingLog } from './common/types/log.ts';

// Asks whoever brought Eara who is in the call. The worker sends the question, because it is the one
// connected to every chat, and the answer is saved in the database, where we look for it.

/** People come in one after the other, so they are asked about together. */
const ASK_AFTER_MS = 5_000;
const LOOK_EVERY_MS = 2_000;

interface ConfirmDeps {
  jobs: JobQueue;
  operations: Pick<AgentOperations, 'get'>;
  clock: Clock;
  ids: Ids;
  log: MeetingLog;
  askAfterMs?: number;
  lookEveryMs?: number;
}

export interface WhoIsThere {
  /** Whoever brought Eara. Only their answer counts. */
  scope: Scope;
  botId: string;
  title: string;
  people: readonly PersonHere[];
}

const ANSWERS: Partial<Record<OperationStatus, boolean>> = {
  applied: true,
  declined: false,
  failed: false,
  expired: false,
};

/** Resolves once they answer, and rejects when the signal stops it. */
export function createAskWhoIsThere({
  jobs,
  operations,
  clock,
  ids,
  log,
  askAfterMs = ASK_AFTER_MS,
  lookEveryMs = LOOK_EVERY_MS,
}: ConfirmDeps) {
  return async ({ scope, ...call }: WhoIsThere, signal: AbortSignal): Promise<boolean> => {
    await sleep(askAfterMs, undefined, { signal });
    const operationId = ids.uuid();
    await jobs.enqueue(
      {
        kind: 'confirm_people',
        dedupeKey: operationId,
        workspaceId: scope.workspaceId,
        payload: { ...call, scope, operationId, people: [...call.people] },
      },
      clock.now(),
    );
    log('asked who is here', { people: call.people.length });

    while (true) {
      await sleep(lookEveryMs, undefined, { signal });
      // A look that fails is made again. Memory stays closed meanwhile.
      const operation = await operations.get(scope, operationId).catch(() => null);
      const answer = operation && ANSWERS[operation.status];
      if (typeof answer === 'boolean') {
        log('who is here was answered', { confirmed: answer });
        return answer;
      }
    }
  };
}
