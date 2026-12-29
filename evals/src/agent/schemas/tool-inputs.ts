import { z } from 'zod';

export const MeetingToBook = z.object({
  title: z.string().min(1).max(200),
  attendees: z.array(z.string().min(1)).min(1).describe('Names, as the team knows them.'),
  start: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(5).max(480),
});

export const NewIssue = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(4000).optional(),
});

export const IssueToClose = z.object({
  number: z.number().int().positive(),
  comment: z.string().max(2000).optional(),
});
