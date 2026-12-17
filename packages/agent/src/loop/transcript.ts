import type { AssistantIdentity, Person, RecentTurn } from '@eara/core';
import type { CitableItem, ToolOutput } from '../tools/kit.ts';

// What the model reads. Everything a person wrote or a tool returned goes in as JSON
// inside tags, so no text in it can break the framing or pass for an instruction.

const day = (date: Date) => date.toISOString().slice(0, 10);

export function firstMessage(input: {
  assistant: AssistantIdentity;
  asker: Person;
  today: Date;
  asOf: Date | undefined;
  earlierTurns: readonly RecentTurn[];
  message: string;
}): string {
  return [
    // Set by the workspace owner: who it speaks as, never what rules it follows.
    '<assistant_profile>',
    JSON.stringify(input.assistant),
    '</assistant_profile>',
    '',
    `Asker: ${input.asker.displayName}`,
    `Today: ${day(input.today)}`,
    ...(input.asOf === undefined ? [] : [`As of: ${day(input.asOf)}`]),
    ...(input.earlierTurns.length === 0
      ? []
      : ['', '<earlier_turns>', JSON.stringify(input.earlierTurns), '</earlier_turns>']),
    '',
    '<message>',
    JSON.stringify(input.message),
    '</message>',
  ].join('\n');
}

/** A tool's output as the model reads it: citable items with their refs, then any extra data. */
export function toolOutputText(
  output: ToolOutput,
  refs: readonly { ref: string; receipt: CitableItem }[],
): string {
  const items = refs.map(({ ref, receipt }) => ({ ref, type: receipt.type, text: receipt.text }));
  return JSON.stringify({ items, ...output.data });
}

export const errorText = (error: { code: string; message: string }): string =>
  JSON.stringify({ error });
