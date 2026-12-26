/** Stops the command when there is no key to reach the models with. `what` says what needs it. */
export function requireModelKey(what: string): void {
  if (process.env['OPENAI_API_KEY']) return;
  console.error(`${what} need OPENAI_API_KEY to run.`);
  process.exit(1);
}
