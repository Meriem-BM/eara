import type { CalendarDay } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { Company } from '../../common/types/company.ts';
import type { MockWorld, RunTool } from '../types/mocks.ts';
import { createBookingTool, createCalendar } from './calendar.ts';
import { createMockCompany } from './company.ts';
import { createFaults } from './fault-injection.ts';
import { createGithub } from './github.ts';
import { createIssueTools } from './issues.ts';
import { createWeb } from './web.ts';

// Everything a case can act on, from the company's mock-tools.json. It lives in memory and is
// put back before each case, so nothing leaves the process.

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
