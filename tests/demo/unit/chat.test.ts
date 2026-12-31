import { type ChatPerson, runChat } from '@demo/chat.ts';
import { describe, expect, it } from 'vitest';

const LINA: ChatPerson = { id: 'lina', name: 'Lina Haddad' };
const OMAR: ChatPerson = { id: 'omar', name: 'Omar Said' };

/** Runs the chat on what someone types, and returns what was asked and what they read. */
async function typed(...lines: string[]) {
  const asked: string[] = [];
  let screen = '';
  await runChat({
    people: [LINA, OMAR],
    questions: ['When do we launch?'],
    lines: (async function* () {
      yield* lines;
    })(),
    write: (text) => {
      screen += text;
    },
    prompt: () => {},
    ask: async (person, question) => {
      asked.push(`${person.id}: ${question}`);
      return `answer for ${person.id}`;
    },
  });
  return { asked, screen };
}

describe('runChat', () => {
  it('asks as the first person until someone else is picked, by any part of their name', async () => {
    const { asked, screen } = await typed('Hello', '/as omar', 'Hello', '/as HADDAD', 'Hello');

    expect(asked).toEqual(['lina: Hello', 'omar: Hello', 'lina: Hello']);
    expect(screen).toContain('answer for omar');
  });

  it('stays the same person when the name is nobody in the company', async () => {
    const { asked, screen } = await typed('/as Pieter', '/as', 'Hello');

    expect(asked).toEqual(['lina: Hello']);
    expect(screen).toContain('Omar');
  });

  it('asks a suggested question by its number, and nothing for an empty line', async () => {
    const { asked } = await typed('', '  ', '1');

    expect(asked).toEqual(['lina: When do we launch?']);
  });

  it('never sends a mistyped command as a question, and stops at /quit', async () => {
    const { asked } = await typed('/sa omar', '/quit', 'Hello');

    expect(asked).toEqual([]);
  });
});
