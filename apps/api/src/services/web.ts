import { createTavilySearch } from '@eara/integrations';
import type { ApiEnv } from '../config/env.ts';

/** Web search. Null until its key is set. */
export const connectWeb = ({ TAVILY_API_KEY: apiKey }: ApiEnv) =>
  apiKey ? createTavilySearch({ apiKey, fetch }) : null;
