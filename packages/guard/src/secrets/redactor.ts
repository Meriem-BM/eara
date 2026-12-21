import type { Detector, Finding, Redacted } from './types.ts';

/** What a secret is replaced by. Detectors skip it, so redacting twice changes nothing. */
export const markerOf = (kind: string): string => `[removed: ${kind}]`;

/**
 * A redactor built from detectors, most trusted first: a span an earlier detector claimed
 * isn't claimed again. Add a detector to find a new kind; none of the others change.
 */
export function createRedactor<Kind extends string>(
  detectors: readonly Detector<Kind>[],
): (text: string) => Redacted<Kind> {
  return (text) => {
    const claimed: Finding<Kind>[] = [];
    for (const finding of detectors.flatMap((detector) => detector.find(text))) {
      if (!claimed.some((other) => overlaps(finding, other))) claimed.push(finding);
    }
    if (claimed.length === 0) return { text, kinds: [] };
    claimed.sort((a, b) => a.start - b.start);
    let out = '';
    let from = 0;
    for (const finding of claimed) {
      out += text.slice(from, finding.start) + markerOf(finding.kind);
      from = finding.end;
    }
    return { text: out + text.slice(from), kinds: claimed.map((finding) => finding.kind) };
  };
}

const overlaps = (a: Finding<string>, b: Finding<string>) => a.start < b.end && b.start < a.end;

/** Every match of a global pattern, as findings of one kind. */
export const findAll = <Kind extends string>(
  pattern: RegExp,
  text: string,
  kind: Kind,
): Finding<Kind>[] =>
  [...text.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
  }));
