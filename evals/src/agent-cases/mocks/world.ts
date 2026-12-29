import type { Tool } from '@eara/agent';
import type { CalendarDay, CalendarReader, GithubReader, WebSearch } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { Company } from '../../datasets/company/company.ts';
import { createBookingTool, createCalendar } from './calendar.ts';
import { createMockCompany, type MockCompany } from './company.ts';
import { createFaults, type Faults, type RunTool } from './fault-injection.ts';
import { createGithub } from './github.ts';
import { createIssueTools } from './issues.ts';
import { createWeb } from './web.ts';

// Everything a case can act on, from the company's mock-tools.json. It lives in memory and is
// put back before each case, so nothing leaves the process.

/** Tools that change something: a run must plan before any of them runs. */
export const ACTION_TOOLS = new Set(['open_issue', 'close_issue', 'book_meeting']);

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

export function createMockWorld(
  company: Pick<Company, 'askDay' | 'calendarOwner' | 'mockTools' | 'tracker'>,
  people: readonly SeededPerson[],
): MockWorld {
  let reads: CalendarDay[] = [];
  let reached: string[] = [];
  let withFault = createFaults({});
  let settings = createMockCompany(people);

  const runTool: RunTool = (tool, work) => {
    reached.push(tool);
    return withFault(tool, work);
  };
  const issues = createIssueTools(company, runTool);

  return {
    tools: [...issues.tools, createBookingTool(runTool)],
    calendar: createCalendar(company, people, (read) => reads.push(read)),
    web: createWeb(company.mockTools),
    github: createGithub(company.mockTools),
    company: () => settings,
    calendarReads: () => reads,
    reached: () => reached,
    reset: (faults) => {
      reads = [];
      reached = [];
      withFault = createFaults(faults);
      settings = createMockCompany(people);
      issues.reset();
    },
  };
}
