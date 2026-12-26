/** 95%: how sure the range is. */
const Z = 1.96;

/**
 * Where a share really lies, given how few items it was measured on (Wilson's interval): 27 right
 * of 32 is 84%, but the next 32 could give anything from 68% to 93%.
 */
export function rangeOf(share: number, items: number): readonly [number, number] {
  const z2 = Z * Z;
  const middle = share + z2 / (2 * items);
  const spread = Z * Math.sqrt((share * (1 - share)) / items + z2 / (4 * items * items));
  const scale = 1 + z2 / items;
  return [Math.max(0, (middle - spread) / scale), Math.min(1, (middle + spread) / scale)];
}
