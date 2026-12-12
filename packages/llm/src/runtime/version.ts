import { createHash } from 'node:crypto';

/**
 * The version saved with what a model task produces: `extract@v1-3fa9c2/<model>`.
 * The short hash of the prompt text changes whenever the prompt is edited, so old
 * output stays traceable without anyone managing version numbers.
 */
export function taskVersion(
  task: string,
  promptVersion: number,
  prompt: string,
  modelRef: string,
): string {
  const hash = createHash('sha256').update(prompt).digest('hex').slice(0, 6);
  return `${task}@v${promptVersion}-${hash}/${modelRef}`;
}
