import { createHash } from 'node:crypto';

/**
 * The version saved with what a prompt produces: `extract@v1-3fa9c2/<model>`. The short hash
 * changes with the prompt's text, so old output stays traceable.
 */
export function versionLabel(
  name: string,
  version: number,
  text: string,
  modelRef: string,
): string {
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 6);
  return `${name}@v${version}-${hash}/${modelRef}`;
}
