import type { ChatMessage, ToolResult } from '../model/chat-model.ts';

// What the model reads at a step, fitted to a budget. Only tool results give way, oldest
// first, each to its brief (refs and first words); the latest read is what the model
// just asked for, so it stays whole. What people wrote is never shortened. The
// run's own conversation isn't changed: this is the view one step sends.

/** About four characters a token: an estimate, with no tokenizer to depend on. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

function messageTokens(message: ChatMessage): number {
  switch (message.role) {
    case 'user':
      return estimateTokens(message.content);
    case 'assistant':
      return message.toolCalls.reduce(
        (sum, call) => sum + estimateTokens(call.name + JSON.stringify(call.input)),
        0,
      );
    case 'tool':
      return message.results.reduce((sum, result) => sum + estimateTokens(result.output), 0);
  }
}

export function fitContext(
  messages: readonly ChatMessage[],
  budget: number,
): { messages: ChatMessage[]; tokens: number; shortened: number } {
  const fitted = [...messages];
  let tokens = fitted.reduce((sum, message) => sum + messageTokens(message), 0);
  let shortened = 0;
  // What it last read stays whole, with anything after it (a repair, an answer to a
  // question, an approval's result): those are small and carry no brief.
  const lastRead = fitted.findLastIndex(
    (message) =>
      message.role === 'tool' && message.results.some((result) => result.brief !== undefined),
  );
  for (let index = 0; index < lastRead && tokens > budget; index += 1) {
    const message = fitted[index];
    if (message?.role !== 'tool') continue;
    const results: ToolResult[] = [];
    for (const result of message.results) {
      // A result no longer than its brief is already as short as it gets.
      const shorter = result.brief !== undefined && result.brief.length < result.output.length;
      if (tokens <= budget || result.brief === undefined || !shorter) {
        results.push(result);
        continue;
      }
      tokens += estimateTokens(result.brief) - estimateTokens(result.output);
      shortened += 1;
      results.push({ ...result, output: result.brief });
    }
    fitted[index] = { role: 'tool', results };
  }
  return { messages: fitted, tokens, shortened };
}
