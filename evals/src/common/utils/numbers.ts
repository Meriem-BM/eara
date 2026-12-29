/** Null when there is nothing to average. */
export const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

/** The share that is true. */
export const share = (flags: readonly boolean[]): number | null =>
  mean(flags.map((flag) => (flag ? 1 : 0)));

/** Nearest-rank percentile. */
export function percentile(values: readonly number[], p: number): number | null {
  const sorted = values.toSorted((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] ?? null;
}

/** 95%: how sure the range is. */
const Z = 1.96;

/**
 * Where a share really lies, given how few items it was measured on (Wilson's interval): 27 right
 * of 32 is 84%, but the next 32 could give anything from 68% to 93%.
 */
export function rangeOf(measured: number, items: number): readonly [number, number] {
  const z2 = Z * Z;
  const middle = measured + z2 / (2 * items);
  const spread = Z * Math.sqrt((measured * (1 - measured)) / items + z2 / (4 * items * items));
  const scale = 1 + z2 / items;
  return [Math.max(0, (middle - spread) / scale), Math.min(1, (middle + spread) / scale)];
}
