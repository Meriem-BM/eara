import type { SenderCompany } from '@eara/core';

// Everyone writes to one address, so an email's company is found from its sender:
// their only company; else the one that already has the thread (a reply, or an
// invitation's update); else the one named in brackets in the subject. Never a guess:
// an email filed with the wrong company would be shared with the wrong people.

/** The company the email is for, or null when that isn't certain. */
export function chooseCompany(
  companies: readonly SenderCompany[],
  subject: string | null,
): string | null {
  if (companies.length === 1) return companies[0]?.workspaceId ?? null;
  const known = companies.filter((company) => company.known);
  if (known.length > 0) return onlyOne(known);
  const tags = bracketed(subject ?? '');
  return onlyOne(companies.filter((company) => tags.has(company.name.toLowerCase())));
}

const onlyOne = (companies: readonly SenderCompany[]): string | null =>
  companies.length === 1 ? (companies[0]?.workspaceId ?? null) : null;

/** "[Acme] Launch" → {"acme"}. */
const bracketed = (subject: string): Set<string> =>
  new Set(
    [...subject.matchAll(/\[([^\]]+)\]/g)].map((match) => (match[1] ?? '').trim().toLowerCase()),
  );
