import { z } from 'zod';

export const SearchResponse = z.object({
  results: z.array(z.object({ title: z.string(), url: z.string(), content: z.string() })),
});

export const ExtractResponse = z.object({
  results: z.array(z.object({ url: z.string(), raw_content: z.string().nullable() })),
});
