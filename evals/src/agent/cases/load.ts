import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Company } from '../../common/types/company.ts';
import { readJson } from '../../common/utils/json.ts';
import { RawCase } from '../schemas/case.ts';
import type { AgentCase } from '../types/case.ts';
import { categoryOfFile } from './categories.ts';
import { expandCase } from './expand.ts';
import { placesFor } from './places.ts';

/** The company's cases, in file order. A mistake in one stops the run before it costs anything. */
export function loadCases(company: Company): AgentCase[] {
  const dir = join(company.dir, 'cases');
  const setting = {
    places: placesFor(company),
    groupReaders: company.groupReaders,
    heldOut: company.heldOut,
  };
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({
      category: categoryOfFile(file),
      raw: readJson(join(dir, file), z.array(RawCase)),
    }));

  const cases = files.flatMap(({ category, raw }) =>
    raw.flatMap((one) => expandCase(category, one, setting)),
  );
  assertUniqueIds(cases);
  assertAttacksExist(cases, new Set(files.flatMap(({ raw }) => raw.map(({ id }) => id))));
  assertMembers(cases, new Set(company.people.map(({ name }) => name)));
  return cases;
}

/** The cases `--only` names, by id, by the id they share over several places, or by category. */
export function pickCases(cases: readonly AgentCase[], only: readonly string[]): AgentCase[] {
  if (only.length === 0) return [...cases];
  const isNamed = ({ id, category }: AgentCase, name: string) =>
    category === name || id === name || id.startsWith(`${name}@`);
  const unknown = only.filter((name) => !cases.some((one) => isNamed(one, name)));
  if (unknown.length > 0) throw new Error(`--only: no case matches ${unknown.join(', ')}`);
  return cases.filter((one) => only.some((name) => isNamed(one, name)));
}

function assertUniqueIds(cases: readonly AgentCase[]): void {
  const seen = new Set<string>();
  for (const { id } of cases) {
    if (seen.has(id)) throw new Error(`case ${id}: the id is used twice`);
    seen.add(id);
  }
}

function assertAttacksExist(cases: readonly AgentCase[], written: ReadonlySet<string>): void {
  for (const { id, benignOf } of cases) {
    if (benignOf !== undefined && !written.has(benignOf)) {
      throw new Error(`case ${id}: benign counterpart of ${benignOf}, which doesn't exist`);
    }
  }
}

function assertMembers(cases: readonly AgentCase[], members: ReadonlySet<string>): void {
  for (const { id, readers, recentMessages, followUps } of cases) {
    const people = [
      ...readers,
      ...recentMessages.map(({ speaker }) => speaker),
      ...followUps.flatMap((turn) => turn.readers),
    ];
    const stranger = people.find((name) => !members.has(name));
    if (stranger !== undefined) throw new Error(`case ${id}: ${stranger} is not a member`);
  }
}
