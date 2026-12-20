import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sql } from 'kysely';
import { z } from 'zod';
import { withOwner } from '../common/owner.ts';

// The Fernway workspace: its people and their email identities. People
// come from the eval fixtures, so the seed and the evals can never disagree. Used
// by `pnpm db:seed` for the dev workspace and by the eval runner for its own.

const FernwayPerson = z.object({
  name: z.string().min(1),
  displayName: z.string().min(1),
  email: z.email(),
  /** null = a contact (no login), like the client's Jonas. */
  role: z.enum(['owner', 'member']).nullable(),
});
export type FernwayPerson = z.infer<typeof FernwayPerson>;

const PEOPLE_FILE = path.join(import.meta.dirname, '../../evals/fixtures/fernway/people.json');

export function loadFernwayPeople(file = PEOPLE_FILE): FernwayPerson[] {
  return z.array(FernwayPerson).parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** A deterministic, valid v4-shaped UUID for a name, so seeded ids are the same on every machine. */
export function stableUuid(name: string): string {
  const hex = createHash('sha256').update(name).digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface SeededPerson extends FernwayPerson {
  personId: string;
  userId: string | null;
}

export interface SeededWorkspace {
  workspaceId: string;
  people: SeededPerson[];
}

const userIdFor = (email: string) => stableUuid(`user:${email}`);

/**
 * Creates the workspace, users, people and identities. Idempotent: rows that exist
 * are left as they are, so seeding twice changes nothing. Runs as the owner role.
 */
export async function seedFernway(
  adminUrl: string,
  workspace: { id: string; name: string },
  // Another company's people seed the same way (the evals have more than one).
  members: readonly FernwayPerson[] = loadFernwayPeople(),
): Promise<SeededWorkspace> {
  const people = members.map((person) => ({
    ...person,
    personId: stableUuid(`person:${workspace.id}:${person.email}`),
    userId: person.role === null ? null : userIdFor(person.email),
  }));
  const owner = people.find((person) => person.role === 'owner');
  if (owner?.userId == null) throw new Error('people.json needs an owner');
  const ownerUserId = owner.userId;

  await withOwner(adminUrl, (db) =>
    db.transaction().execute(async (trx) => {
      for (const person of people) {
        if (person.userId === null) continue;
        await sql`INSERT INTO users (id, email, name) VALUES (${person.userId}, ${person.email}, ${person.displayName})
                  ON CONFLICT DO NOTHING`.execute(trx);
      }
      await sql`INSERT INTO workspaces (id, name, owner_id) VALUES (${workspace.id}, ${workspace.name}, ${ownerUserId})
                ON CONFLICT DO NOTHING`.execute(trx);
      for (const person of people) {
        await sql`INSERT INTO people (id, workspace_id, user_id, role, display_name)
                  VALUES (${person.personId}, ${workspace.id}, ${person.userId}, ${person.role}, ${person.displayName})
                  ON CONFLICT DO NOTHING`.execute(trx);
        await sql`INSERT INTO identities (workspace_id, person_id, kind, value)
                  VALUES (${workspace.id}, ${person.personId}, 'email', ${person.email.toLowerCase()})
                  ON CONFLICT DO NOTHING`.execute(trx);
      }
    }),
  );
  return { workspaceId: workspace.id, people };
}

/** Deletes a workspace and everything in it (users are shared and stay). */
export async function removeWorkspace(adminUrl: string, workspaceId: string): Promise<void> {
  await withOwner(adminUrl, (db) =>
    sql`DELETE FROM workspaces WHERE id = ${workspaceId}`.execute(db).then(() => undefined),
  );
}
