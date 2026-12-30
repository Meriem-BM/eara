/** What a server may not have set up. A tool that needs one is only offered where it is. */
export const SERVICES = [
  'data',
  'meetings',
  'web',
  'github',
  'githubChanges',
  'teammates',
  'followUps',
] as const;

export type Service = (typeof SERVICES)[number];
