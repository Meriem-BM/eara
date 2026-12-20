/** The ids once each, in order: the same people always give the same list. */
export const uniqueSorted = (ids: readonly string[]): string[] => [...new Set(ids)].sort();

/** For `.find` and `.filter`: keeps only what is there, typed as such. */
export const isDefined = <T>(value: T | undefined): value is T => value !== undefined;

/** An item a list is known to have, e.g. one vector per text: a gap is a bug, so it throws. */
export function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`missing item ${index}`);
  return value;
}
