import type { ExportedWords, PersonalExport } from '@eara/core';

type Turn = { question: string; answer: string | null; at: Date };

const day = (at: Date) => at.toISOString().slice(0, 10);

/** Someone's data as a text file anyone can open. */
export function exportText(company: string, mine: PersonalExport, asked: readonly Turn[]): string {
  return [
    `Your data at ${company}`,
    section(
      'What I remember that only you can see',
      mine.remembered.map(
        ({ since, kind, content, current }) =>
          `${day(since)} (${kind}${current ? '' : ', replaced since'}): ${content}`,
      ),
    ),
    section('Your private conversations', mine.conversations.map(excerpt)),
    section('What you said in conversations with others', mine.saidToOthers.map(excerpt)),
    section(
      'What you asked me',
      asked.map(
        ({ at, question, answer }) =>
          `${day(at)}\nYou: ${question}\nMe: ${answer ?? '(no answer)'}`,
      ),
    ),
  ].join('\n\n');
}

const section = (title: string, entries: readonly string[]) =>
  `== ${title} ==\n\n${entries.length === 0 ? 'Nothing.' : entries.join('\n\n')}`;

const excerpt = ({ at, title, channel, text }: ExportedWords) =>
  `${day(at)}, ${title ?? 'untitled'} (${channel})\n${text}`;
