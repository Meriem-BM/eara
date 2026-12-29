import type { GithubAnswer, GithubReader } from '@eara/core';
import type { Company } from '../../datasets/company/company.ts';

// The issues on everyone's GitHub. There are no comments, pull requests or files.

/** Null for a company without any: its cases then run without GitHub. */
export function createGithub({ githubIssues }: Company['mockTools']): GithubReader | null {
  if (githubIssues.length === 0) return null;
  const items = githubIssues.map(({ repo, number, title, body }) => ({
    id: `${repo}#${number}`,
    text: `${repo}#${number}\ntitle: ${title}\nbody: ${body}`,
  }));
  const found = (matches: typeof items): GithubAnswer => ({ status: 'connected', items: matches });
  return {
    search: async (_, what) => found(what === 'issues' ? items : []),
    read: async (_, { repo, number, part }) =>
      found(part === 'description' ? items.filter(({ id }) => id === `${repo}#${number}`) : []),
    file: async () => found([]),
  };
}
