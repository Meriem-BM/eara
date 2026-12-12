import type { ScopedTx } from '@eara/core';
import type { Tx } from '../../connection/scope.ts';

type ParticipantMethods = Pick<ScopedTx, 'matchParticipants'>;

const key = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

export function participantMethods(trx: Tx, workspaceId: string): ParticipantMethods {
  return {
    matchParticipants: async (participants) => {
      // An empty room: nothing to match, and `in ()` is not valid SQL.
      if (participants.length === 0) return [];
      const emails = [
        ...new Set(participants.flatMap((p) => (p.email === null ? [] : [key(p.email)]))),
      ];
      const names = [...new Set(participants.map((p) => key(p.name)))];

      const byEmail = new Map<string, string>();
      if (emails.length > 0) {
        const rows = await trx
          .selectFrom('identities as i')
          .innerJoin('people as p', 'p.id', 'i.person_id')
          .select(['i.value', 'i.person_id'])
          .where('i.workspace_id', '=', workspaceId)
          .where('i.kind', '=', 'email')
          .where((eb) => eb(eb.fn('lower', ['i.value']), 'in', emails))
          .where('p.merged_into', 'is', null)
          .execute();
        for (const row of rows) byEmail.set(key(row.value), row.person_id);
      }

      // Everyone a name could mean: display names and names seen in earlier meetings.
      const byName = new Map<string, Set<string>>();
      const add = (name: string, personId: string) =>
        byName.set(key(name), (byName.get(key(name)) ?? new Set()).add(personId));
      const named = await trx
        .selectFrom('people')
        .select(['id', 'display_name'])
        .where('workspace_id', '=', workspaceId)
        .where('merged_into', 'is', null)
        .where((eb) => eb(eb.fn('lower', ['display_name']), 'in', names))
        .execute();
      for (const row of named) add(row.display_name, row.id);
      const heard = await trx
        .selectFrom('identities as i')
        .innerJoin('people as p', 'p.id', 'i.person_id')
        .select(['i.value', 'i.person_id'])
        .where('i.workspace_id', '=', workspaceId)
        .where('i.kind', '=', 'meeting_name')
        .where((eb) => eb(eb.fn('lower', ['i.value']), 'in', names))
        .where('p.merged_into', 'is', null)
        .execute();
      for (const row of heard) add(row.value, row.person_id);

      return participants.map((participant) => {
        const email = participant.email === null ? undefined : byEmail.get(key(participant.email));
        if (email !== undefined) return email;
        const candidates = byName.get(key(participant.name));
        // Two people with this name: guessing could say one person's memory to the other.
        return candidates?.size === 1 ? ([...candidates][0] ?? null) : null;
      });
    },
  };
}
