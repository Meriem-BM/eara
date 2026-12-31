import { PassThrough } from 'node:stream';
import { openTerminal } from '@demo/terminal.ts';
import { describe, expect, it } from 'vitest';

describe('openTerminal', () => {
  it('still gives every line, and takes a prompt, once the input has ended', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const terminal = openTerminal(input, output);
    input.end('first\nsecond\n');
    await new Promise((resolve) => setTimeout(resolve, 10));

    const lines: string[] = [];
    for await (const line of terminal.lines) {
      lines.push(line);
      terminal.prompt('Lina > ');
    }

    expect(lines).toEqual(['first', 'second']);
  });
});
