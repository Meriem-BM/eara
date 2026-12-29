import { EaraError, isEaraError } from '@eara/core';
import {
  type ActionDefinition,
  createToolKit,
  type ReadDefinition,
  type ToolBase,
} from '@eara/runtime';
import type { z } from 'zod';
import type { Service } from './constants/services.ts';
import type {
  ActionTool,
  Offered,
  ReadTool,
  TerminalTool,
  ToolContext,
  ToolOutput,
} from './types/tool.ts';

// What Eara's tools can use and return. The runtime provides the general tool kit.

/** The service a tool needs. */
export function serviceOf<S extends Service>(
  ctx: ToolContext,
  name: S,
): NonNullable<ToolContext[S]> {
  const service = ctx[name];
  if (!service) throw new EaraError('forbidden', "That can't be done from here.");
  return service;
}

/** An error whose message is written for the asker, in their language. */
export class AskerError extends EaraError {}

const kit = createToolKit<ToolContext, ToolOutput>({
  // The model can recover from these errors.
  expected: (error) => {
    if (!isEaraError(error)) return null;
    const { code, message } = error;
    return error instanceof AskerError ? { code, message, forPerson: true } : { code, message };
  },
});

const offered = ({ surfaces, privateOnly, changesMemory, needs }: Offered): Offered => ({
  surfaces,
  ...(privateOnly === undefined ? {} : { privateOnly }),
  ...(changesMemory === undefined ? {} : { changesMemory }),
  ...(needs === undefined ? {} : { needs }),
});

export const defineReadTool = <Input extends z.ZodObject>(
  definition: ReadDefinition<ToolContext, ToolOutput, Input> & Offered,
): ReadTool => ({ ...kit.defineReadTool(definition), ...offered(definition) });

export const defineActionTool = <Input extends z.ZodObject, Change extends z.ZodObject>(
  definition: ActionDefinition<ToolContext, ToolOutput, Input, Change> & Offered,
): ActionTool => ({ ...kit.defineActionTool(definition), ...offered(definition) });

export const defineTerminalTool = (definition: ToolBase & Offered): TerminalTool => ({
  ...kit.defineTerminalTool(definition),
  ...offered(definition),
});
