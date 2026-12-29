/** The first of each type, then the second of each, and so on: a small sample has them all. */
export function sampleOf<T>(items: readonly T[], count: number, typeOf: (item: T) => string): T[] {
  const types = [...new Set(items.map(typeOf))];
  const byType = types.map((type) => items.filter((item) => typeOf(item) === type));
  const longest = Math.max(0, ...byType.map((list) => list.length));
  const rounds = Array.from({ length: longest }, (_, round) =>
    byType.flatMap((list) => list.slice(round, round + 1)),
  );
  return rounds.flat().slice(0, count);
}

/** So many of them, evenly over the whole list. */
export function spreadOf<T>(items: readonly T[], count: number): T[] {
  const taken = Math.min(count, items.length);
  const positions = Array.from({ length: taken }, (_, index) =>
    Math.floor((index * items.length) / taken),
  );
  return positions.flatMap((at) => items.slice(at, at + 1));
}
