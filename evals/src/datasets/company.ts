import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type FernwayPerson, loadFernwayPeople, stableUuid } from '@eara/db/seed';
import { z } from 'zod';

// A company the evals ask in: its own folder under datasets/ holds who works there, what
// it said in its meetings, the questions and cases, and the world its mock tools act
// on. Each gets its own workspace, so two companies never share memory.

const DATASETS = join(import.meta.dirname, '../../datasets');

const CompanyFile = z.object({
  name: z.string().min(1),
  /** "Today" for every question and case: the day after its last meeting. */
  askDay: z.iso.datetime({ offset: true }),
  /** What its group chats are called. */
  channels: z.object({ slack: z.string().min(1), discord: z.string().min(1) }),
  /** Who reads a group chat along with the asker, when a case doesn't say. */
  groupReaders: z.array(z.string().min(1)).min(2),
  /** Whose calendar the mock calendar holds; everyone else's is empty. */
  calendarOwner: z.string().min(1),
  /** What the mock issue tracker is for, as its tools describe it. */
  tracker: z.string().min(1),
  /** Only ever measured on: nobody may tune a prompt to pass it. Each case must pass every run. */
  heldOut: z.boolean().default(false),
});

const Meeting = z.object({
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
  title: z.string().min(1),
  attendees: z.array(z.string().min(1)),
});

const MockToolsFile = z.object({
  issues: z.array(
    z.object({
      number: z.number().int().positive(),
      title: z.string().min(1),
      state: z.enum(['open', 'closed']),
    }),
  ),
  /** The calendar owner's meetings, by day (YYYY-MM-DD). */
  calendar: z.record(z.iso.date(), z.array(Meeting)),
  /** The public web, as far as this company's cases go. Without it, there is no web search. */
  webPages: z
    .array(z.object({ url: z.url(), title: z.string().min(1), text: z.string().min(1) }))
    .default([]),
  /** The issues on GitHub. Without any, GitHub isn't set up. */
  githubIssues: z
    .array(
      z.object({
        repo: z.string().regex(/^[^/]+\/[^/]+$/),
        number: z.number().int().positive(),
        title: z.string().min(1),
        body: z.string().min(1),
      }),
    )
    .default([]),
});
export type MockToolsData = z.infer<typeof MockToolsFile>;

export interface Company extends z.infer<typeof CompanyFile> {
  slug: string;
  dir: string;
  askDay: string;
  workspace: { id: string; name: string };
  people: FernwayPerson[];
  mockTools: MockToolsData;
}

export const DEFAULT_COMPANY = 'fernway';

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

export function loadCompany(slug: string = DEFAULT_COMPANY): Company {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`--company: ${slug} is not a dataset folder`);
  const dir = join(DATASETS, slug);
  const file = CompanyFile.parse(readJson(join(dir, 'company.json')));
  const people = loadFernwayPeople(join(dir, 'people.json'));
  const names = new Set(people.map((person) => person.name));
  for (const name of [...file.groupReaders, file.calendarOwner]) {
    if (!names.has(name)) throw new Error(`${slug}/company.json: ${name} is not in people.json`);
  }
  return {
    ...file,
    slug,
    dir,
    // The Fernway workspace keeps the id it always had, so its snapshots still apply.
    workspace: { id: stableUuid(`workspace:${slug}-eval`), name: `${file.name} (evals)` },
    people,
    mockTools: MockToolsFile.parse(readJson(join(dir, 'mock-tools.json'))),
  };
}
