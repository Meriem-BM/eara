import { z } from 'zod';

export const Repository = z.object({ private: z.boolean() });

export const Issue = z.object({
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  html_url: z.url(),
  created_at: z.coerce.date(),
  /** Only on a pull request, which GitHub also counts as an issue. */
  pull_request: z.unknown().optional(),
});

export const Comment = z.object({
  body: z.string(),
  html_url: z.url(),
  created_at: z.coerce.date(),
  user: z.object({ login: z.string() }).nullable(),
});

export const Made = z.object({ html_url: z.url() });
