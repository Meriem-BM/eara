import { createInterface } from 'node:readline';

// What is typed and shown. Readline draws the prompt, so deleting a letter doesn't wipe it.

export function openTerminal(input: NodeJS.ReadableStream, output: NodeJS.WritableStream) {
  const readline = createInterface({ input, output });
  // Listening from now on, so nothing typed early is lost.
  const lines = readline[Symbol.asyncIterator]();
  let open = true;
  readline.once('close', () => {
    open = false;
  });

  return {
    lines,
    write: (text: string) => {
      output.write(text);
    },
    prompt: (text: string) => {
      // The input can end while an answer is on its way.
      if (!open) return;
      readline.setPrompt(text);
      readline.prompt();
    },
    close: () => readline.close(),
  };
}
