import type { AgentDeps, Tool, ToolOutput } from '@eara/agent';
import type { CalendarDay, CalendarReader, GithubReader, WebSearch } from '@eara/core';
import type { Breakable, Faults } from '../schemas/faults.ts';

export type MockCompany = NonNullable<AgentDeps['data']>;

export interface MockWorld {
  /** The tools an action case adds to the agent's own. */
  tools: readonly Tool[];
  calendar: CalendarReader;
  /** Null for a company that has no web pages. */
  web: WebSearch | null;
  /** Null for a company that has no GitHub. */
  github: GithubReader | null;
  /** The company's settings and members, as they are since the last reset. */
  company(): MockCompany;
  /** What the calendar returned since the last reset, in order: traces don't keep it. */
  calendarReads(): readonly CalendarDay[];
  /** The issue and booking tools that really ran since the last reset, broken or not. */
  reached(): readonly string[];
  /** Back to the start, before each case. The faults last until the next one. */
  reset(faults: Faults): void;
}

/** Runs what a tool does. */
export type RunTool = (tool: Breakable, work: () => Promise<ToolOutput>) => Promise<ToolOutput>;
