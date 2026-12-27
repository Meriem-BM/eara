import { namesIn } from '@eara/memory';
import { ROOM } from '../../common/constants/limits.ts';
import { NAME } from '../../common/constants/words.ts';

// Names the transcriber should expect. Speech to text misspells unusual names, and a
// misheard project name turns a question memory can answer into "I don't have that".

export interface NameSources {
  participants: readonly string[];
  title: string;
  records: readonly string[];
}

export function keytermsFor(sources: NameSources): string[] {
  // A word of a participant's name ("Said" in "Omar Said") is already covered by the name.
  const nameWords = new Set(
    sources.participants.flatMap((name) => name.toLowerCase().split(/\s+/)),
  );
  const fromRecords = sources.records
    .flatMap((content) => namesIn(content))
    .filter((word) => !nameWords.has(word.toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const term of [NAME, ...sources.participants, sources.title, ...fromRecords]) {
    const trimmed = term.trim();
    const key = trimmed.toLowerCase();
    if (trimmed === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.slice(0, ROOM.maxKeyterms);
}
