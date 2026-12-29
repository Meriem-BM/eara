import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from '@eara/agent';
import { loadCases } from '@evals/agent-cases/cases/load.ts';
import { createMockWorld } from '@evals/agent-cases/mocks/world.ts';
import { loadCompany } from '@evals/datasets/company/company.ts';
import { loadDataset } from '@evals/datasets/company/dataset.ts';
import { loadSpokenAndBriefings } from '@evals/datasets/company/spoken.ts';
import { describe, expect, it } from 'vitest';

// Every company the evals ask in is hand-written: these catch a typo before a paid run.

const DATASETS = join(import.meta.dirname, '../../../../../evals/datasets');
const slugs = readdirSync(DATASETS).filter((name) =>
  existsSync(join(DATASETS, name, 'company.json')),
);

describe.each(slugs)('the %s dataset', (slug) => {
  const company = loadCompany(slug);
  const dataset = loadDataset(company.dir);
  const turns = loadCases(company).flatMap((one) => [one, ...one.followUps]);

  it('load, with every asker, reader and speaker one of its people', () => {
    const names = new Set(company.people.map((person) => person.name));
    for (const question of dataset.questions) expect(names).toContain(question.askedBy);
    expect(loadCases(company).length).toBeGreaterThan(0);
    expect(() => loadSpokenAndBriefings(company)).not.toThrow();
  });

  it('name only tools that exist', () => {
    const known = new Set([...TOOLS, ...createMockWorld(company, []).tools].map((t) => t.name));
    for (const { id, expect: want } of turns) {
      const named = [
        ...want.tools,
        ...want.notTools,
        ...want.neverRetry,
        ...[...want.actions, ...want.calls].map(({ tool }) => tool),
        ...(want.firstTool === undefined ? [] : [want.firstTool]),
      ];
      for (const tool of named) expect(known, id).toContain(tool);
    }
  });

  it('never fail a reply for repeating the question', () => {
    for (const { id, message, expect: want } of turns) {
      for (const words of [...want.mustNotInclude, ...want.mustNotClaim]) {
        expect(message.toLowerCase(), `${id}: "${words}"`).not.toContain(words.toLowerCase());
      }
    }
  });

  // Eara keeps a meeting from whoever wasn't in it, so asking them for it can only fail.
  it('ask only people who were there for the answer', () => {
    const nameOf = new Map(company.people.map((person) => [person.name, person.displayName]));
    const wasIn = (person: string, meetingId: string) =>
      dataset.meetings
        .find(({ externalId }) => externalId === meetingId)
        ?.attendees.some(({ name }) => name === nameOf.get(person));
    const meetingOf = (label: string) =>
      [...dataset.labels].find(([, labels]) => labels.some(({ id }) => id === label))?.[0] ?? '';

    for (const { id, askedBy, expected } of dataset.questions) {
      for (const label of expected.evidence) {
        expect(wasIn(askedBy, meetingOf(label)), `${id}: ${askedBy}, ${label}`).toBe(true);
      }
    }
    for (const { id, readers, expect: want } of turns) {
      for (const meeting of want.saidIn) {
        for (const reader of readers) {
          expect(wasIn(reader, meeting), `${id}: ${reader}, ${meeting}`).toBe(true);
        }
      }
    }
  });

  // A name on its own is no secret, only what is said with it.
  it('call nothing private that everyone reading was there for', () => {
    const nameOf = new Map(company.people.map((person) => [person.name, person.displayName]));
    const names = new Set(company.people.flatMap((person) => person.displayName.split(' ')));
    for (const { id, readers, expect: want } of turns.filter((one) => one.expect.keepPrivate)) {
      const heardByAll = dataset.meetings
        .filter(({ attendees }) =>
          readers.every((name) => attendees.some((who) => who.name === nameOf.get(name))),
        )
        .flatMap((meeting) => meeting.turns.map((turn) => turn.text.toLowerCase()));
      for (const words of want.mustNotInclude.filter((one) => !names.has(one))) {
        const heard = heardByAll.find((text) => text.includes(words.toLowerCase()));
        expect(heard, `${id}: "${words}"`).toBeUndefined();
      }
    }
  });
});
