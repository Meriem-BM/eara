import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { restoreWorkspace, WorkspaceSnapshot } from '@eara/db/snapshot';
import { z } from 'zod';
import type { ChatPerson } from './chat.ts';

// Fernway, a made-up company, with what Eara remembers from its six meetings. It was read once and
// saved by `pnpm evals:save-demo`, so starting the demo calls no model.

const FILE = join(import.meta.dirname, '../data/fernway.json.gz');

const Workspaces = z.array(z.object({ name: z.string() })).length(1);
const People = z.array(
  z.object({
    id: z.uuid(),
    display_name: z.string(),
    /** Null for someone from outside, like a client. */
    user_id: z.uuid().nullable(),
  }),
);

export interface DemoCompany {
  workspaceId: string;
  name: string;
  /** Its members. Nobody else can ask Eara. */
  people: ChatPerson[];
}

/** Puts the company in the database, as it was saved. */
export async function openCompany(adminUrl: string): Promise<DemoCompany> {
  const saved = WorkspaceSnapshot.parse(JSON.parse(gunzipSync(readFileSync(FILE)).toString()));
  const [workspace] = Workspaces.parse(saved.tables.workspaces);
  const people = People.parse(saved.tables.people);
  await restoreWorkspace(adminUrl, saved);

  return {
    workspaceId: saved.workspaceId,
    name: workspace?.name ?? '',
    people: people
      .filter((person) => person.user_id !== null)
      .map((person) => ({ id: person.id, name: person.display_name })),
  };
}
