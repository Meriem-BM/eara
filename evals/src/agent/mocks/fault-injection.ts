import { setTimeout as sleep } from 'node:timers/promises';
import type { ToolOutput } from '@eara/agent';
import { EaraError } from '@eara/core';
import type { Breakable, Faults } from '../schemas/faults.ts';
import type { RunTool } from '../types/mocks.ts';

// The ways a mock tool can misbehave, so a case can show what Eara makes of it.

/** Long for a chat, and still within the time a reply may take. */
const SLOW_MS = 5_000;

const saying = (id: string, text: string): ToolOutput => ({
  receipts: [{ type: 'live', id, text }],
});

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
