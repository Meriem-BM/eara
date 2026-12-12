// Names the transcriber should expect. Speech to text misspells unusual names, and a
// misheard project name turns a question memory can answer into "I don't have that".

export interface NameSources {
  participants: readonly string[];
  title: string;
  /** The content of the records loaded for the meeting. */
  records: readonly string[];
}

/** Deepgram's limit is generous; past this, more terms dilute the boost. */
const MAX_TERMS = 100;

/** A capitalized word that isn't the first of its sentence: a name, most likely. */
const NAME_IN_TEXT = /(?<![.!?]\s|^)\b\p{Lu}[\p{L}\p{N}-]{2,}/gu;

export function keytermsFor(sources: NameSources): string[] {
  // A word of a participant's name ("Said" in "Omar Said") is already covered by the name.
  const nameWords = new Set(
    sources.participants.flatMap((name) => name.toLowerCase().split(/\s+/)),
  );
  const fromRecords = sources.records
    .flatMap((content) => content.match(NAME_IN_TEXT) ?? [])
    .filter((word) => !nameWords.has(word.toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const term of ['Eara', ...sources.participants, sources.title, ...fromRecords]) {
    const trimmed = term.trim();
    const key = trimmed.toLowerCase();
    if (trimmed === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.slice(0, MAX_TERMS);
}
