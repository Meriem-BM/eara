import { createTavilySearch } from '@eara/integrations';
import type { WorkerEnv } from '../config/env.ts';

/** Web search. Null until its key is set. */
export const connectWeb = ({ TAVILY_API_KEY: apiKey }: WorkerEnv) =>
  apiKey ? createTavilySearch({ apiKey, fetch }) : null;
