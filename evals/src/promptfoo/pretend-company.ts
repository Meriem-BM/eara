import type { AgentDeps } from '@eara/agent';
import { EaraError, type KeepDays } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';

// The company's own settings, for the cases about them: how long things are kept, who gets
// their data and who leaves. All in memory, so nobody is emailed or removed.

export type PretendCompany = NonNullable<AgentDeps['data']>;

export function createPretendCompany(people: readonly SeededPerson[]): PretendCompany {
  let days: KeepDays = 365;
  let members = people.flatMap(({ personId, displayName, email, role }) =>
    role === null ? [] : [{ personId, name: displayName, email }],
  );
  return {
    canEmail: true,
    team: { memberAddresses: async () => members },
    privacy: {
      keepDays: async () => days,
      setKeepDays: async (_scope, chosen) => {
        days = chosen;
      },
      sendExport: async () => 'queued',
      removeMember: async (_scope, personId) => {
        const left = members.filter((member) => member.personId !== personId);
        if (left.length === members.length) throw new EaraError('not_found', 'Not a member.');
        members = left;
      },
    },
  };
}
