/** The first of each type in turn, so a small sample has them all. */
export function sampleOf<T>(items: readonly T[], count: number, typeOf: (item: T) => string): T[] {
  const types = [...new Set(items.map(typeOf))];
  const byType = types.map((type) => items.filter((item) => typeOf(item) === type));
  const longest = Math.max(0, ...byType.map((list) => list.length));
  return Array.from({ length: longest }, (_, index) =>
    byType.flatMap((list) => list.slice(index, index + 1)),
  )
    .flat()
    .slice(0, count);
}
