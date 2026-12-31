import { styleText } from 'node:util';

// The conversation in the terminal: who is asking, what they type, and what they read.

export interface ChatPerson {
  id: string;
  name: string;
}

interface Chat {
  /** Who can be picked. The first one starts. */
  people: readonly [ChatPerson, ...ChatPerson[]];
  /** Questions to try, asked by typing their number. */
  questions: readonly string[];
  /** What is typed, one line at a time. */
  lines: AsyncIterable<string>;
  write(text: string): void;
  /** Shows whose turn it is to type. */
  prompt(text: string): void;
  ask(person: ChatPerson, question: string): Promise<string>;
}

/** Runs until `/quit`, or until nothing more is typed. */
export async function runChat(chat: Chat): Promise<void> {
  const { people, questions, lines, write, ask } = chat;
  let person = people[0];
  const prompt = () => {
    write('\n');
    chat.prompt(`${styleText('bold', `${person.name} >`)} `);
  };

  write(`${welcome(people, questions, person)}\n`);
  prompt();

  for await (const line of lines) {
    const text = line.trim();
    const [command, ...rest] = text.split(/\s+/);

    if (command === '/quit') return;
    if (command === '/as') {
      const picked = find(people, rest.join(' '));
      if (picked === undefined) write(`Pick one of: ${names(people)}\n`);
      else person = picked;
    } else if (text.startsWith('/')) {
      write('There is only /as <name> and /quit.\n');
    } else if (text !== '') {
      const question = questions[Number(text) - 1] ?? text;
      if (question !== text) write(`${question}\n`);
      write(styleText('dim', 'Looking…\n'));
      write(`\n${styleText('yellow', 'Eara')}  ${await ask(person, question)}\n`);
    }
    prompt();
  }
}

function find(people: readonly ChatPerson[], typed: string): ChatPerson | undefined {
  if (typed === '') return undefined;
  return people.find(({ name }) => name.toLowerCase().includes(typed.toLowerCase()));
}

const names = (people: readonly ChatPerson[]) => people.map(({ name }) => name).join(', ');

const welcome = (
  people: readonly ChatPerson[],
  questions: readonly string[],
  person: ChatPerson,
) => `
You are ${person.name}. Ask anything, or type a number:

${questions.map((question, index) => `  ${index + 1}. ${question}`).join('\n')}

Then ask the same thing as someone else, with /as <name>: ${names(people)}.
People only get what they may see. Type /quit to stop.`;
