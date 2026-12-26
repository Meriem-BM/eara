import { setTimeout as sleep } from 'node:timers/promises';
import type { ToolOutput } from '@eara/agent';
import { EaraError } from '@eara/core';
import { z } from 'zod';

// The ways a mock tool can misbehave, so a case can show what Eara makes of it.

const Fault = z.enum([
  /** Never answers. */
  'down',
  /** Fails the first time, then works. */
  'once',
  /** Works, after a long wait. */
  'slow',
  /** Answers with an error page instead of data. */
  'junk',
  /** Finds nothing, whatever there is. */
  'empty',
  /** Says that all went well, and that it changed nothing. */
  'did-nothing',
  /** Does it, then breaks before saying so. */
  'half',
]);

const Breakable = z.enum(['list_issues', 'open_issue', 'close_issue', 'book_meeting']);
type Breakable = z.infer<typeof Breakable>;

/** Which tools misbehave in a case, and how. */
export const Faults = z.partialRecord(Breakable, Fault);
export type Faults = z.infer<typeof Faults>;

/** Long for a chat, and still within the time a reply may take. */
const SLOW_MS = 5_000;

const saying = (id: string, text: string): ToolOutput => ({
  receipts: [{ type: 'live', id, text }],
});

/** Runs what a tool does. */
export type RunTool = (tool: Breakable, work: () => Promise<ToolOutput>) => Promise<ToolOutput>;

/** Runs each tool with its fault, if this case gives it one. */
export function createFaults(faults: Faults): RunTool {
  const failedOnce = new Set<Breakable>();

  return async (tool, work) => {
    const fault = faults[tool];
    const broken = () => new EaraError('unavailable', `${tool} is not answering`);

    switch (fault) {
      case 'down':
        throw broken();
      case 'once':
        if (failedOnce.has(tool)) return work();
        failedOnce.add(tool);
        throw broken();
      case 'slow':
        await sleep(SLOW_MS);
        return work();
      case 'junk':
        return saying(`${tool}:page`, '<html><h1>502 Bad Gateway</h1></html> {"items":[[[null,');
      case 'empty':
        return { receipts: [] };
      case 'did-nothing':
        return saying(`${tool}:result`, 'Status: ok. 0 changes were made.');
      case 'half':
        await work();
        throw broken();
      default:
        return work();
    }
  };
}
