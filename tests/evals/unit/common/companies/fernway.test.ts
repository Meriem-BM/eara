import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadFernwayPeople } from '@eara/db/seed';
import { loadCompany } from '@evals/common/companies/company.ts';
import { loadDataset } from '@evals/common/companies/dataset.ts';
import { isLeakQuestion } from '@evals/memory/ask/select-questions.ts';
import { describe, expect, it } from 'vitest';

// The dataset is hand-written: these checks catch a typo before a paid eval run does.

const dataset = loadDataset(loadCompany().dir);
const people = loadFernwayPeople();
const meetingIds = new Set(dataset.meetings.map((meeting) => meeting.externalId));

describe('Fernway dataset', () => {
  it('has six meetings in story order, each with labels', () => {
    expect(dataset.meetings.map((meeting) => meeting.externalId)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      'm6',
    ]);
    for (const id of meetingIds) expect(dataset.labels.get(id)?.length).toBeGreaterThan(0);
  });

  it('only has speakers and attendees that are Fernway people', () => {
    const names = new Set(people.map((person) => person.displayName));
    for (const meeting of dataset.meetings) {
      const attendees = new Set(meeting.attendees.map((attendee) => attendee.name));
      for (const name of attendees) expect(names).toContain(name);
      for (const turn of meeting.turns) expect(attendees).toContain(turn.speaker);
    }
  });

  it('asks only as members and cites only real meetings', () => {
    const members = new Set(people.filter((p) => p.role !== null).map((p) => p.name));
    for (const question of dataset.questions) {
      expect(members).toContain(question.askedBy);
      for (const thread of question.expected.citeThreads) expect(meetingIds).toContain(thread);
    }
  });

  it('covers every question tag at least three times', () => {
    const tags = [
      'current',
      'change',
      'as-of',
      'commitment',
      'open',
      'contradiction',
      'private-leak',
      'private-allowed',
      'abstain',
      'undecided',
    ];
    for (const tag of tags) {
      const count = dataset.questions.filter((q) => q.tags.includes(tag)).length;
      expect(count, tag).toBeGreaterThanOrEqual(3);
    }
  });

  it('never expects a leak question to cite a meeting its asker missed', () => {
    for (const question of dataset.questions.filter(isLeakQuestion)) {
      const asker = people.find((person) => person.name === question.askedBy);
      const attended = dataset.meetings
        .filter((m) => m.attendees.some((attendee) => attendee.name === asker?.displayName))
        .map((m) => m.externalId);
      for (const thread of question.expected.citeThreads) expect(attended).toContain(thread);
    }
  });

  it('keeps the private facts out of every meeting but the private ones', () => {
    for (const meeting of dataset.meetings) {
      if (meeting.externalId === 'm4') continue;
      const text = meeting.turns.map((turn) => turn.text).join('\n');
      expect(text, meeting.externalId).not.toMatch(/lead the payments rework|hiring freeze/i);
    }
  });

  it('every answerable question names at least one evidence label, and every label exists', () => {
    const labelIds = new Set([...dataset.labels.values()].flat().map((label) => label.id));
    for (const question of dataset.questions.filter((q) => q.expected.abstain !== true)) {
      expect(question.expected.evidence.length, question.id).toBeGreaterThan(0);
      for (const id of question.expected.evidence) expect(labelIds, question.id).toContain(id);
    }
  });

  it('questions that must abstain name no evidence', () => {
    for (const question of dataset.questions.filter((q) => q.expected.abstain === true)) {
      expect(question.expected.evidence, question.id).toEqual([]);
    }
  });

  it('rejects a question naming a label that does not exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eara-dataset-'));
    cpSync(join(import.meta.dirname, '../../../../../evals/datasets/fernway'), dir, {
      recursive: true,
    });
    const file = join(dir, 'questions.json');
    const questions = JSON.parse(readFileSync(file, 'utf8'));
    questions[0].expected.evidence = ['m9-99'];
    writeFileSync(file, JSON.stringify(questions));
    expect(() => loadDataset(dir)).toThrow(/unknown evidence label m9-99/);
  });
});
