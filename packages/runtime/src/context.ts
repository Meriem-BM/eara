import type { ChatMessage, ToolResult } from './model.ts';

// Keeps what the model reads short. The full text is kept elsewhere, so a quote from a
// shortened one can still be checked.

/** The most we show of one item, in characters. */
export const ITEM_CHARS = 1_500;

/** The same for an older result that was shortened. */
export const BRIEF_CHARS = 120;

/** Shortens a text to `max` characters, ending in "…". Never cuts an emoji in half. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = max - 1;
  const splitsCharacter = /[\uD800-\uDBFF]/.test(text.charAt(end - 1));
  return `${text.slice(0, splitsCharacter ? end - 1 : end)}…`;
}

/** Takes items in order until `maxChars` is reached. The first one is always shown. */
export function boundItems<Item extends { text: string }>(
  items: readonly Item[],
  maxChars: number,
): { shown: Item[]; omitted: number } {
  const shown: Item[] = [];
  let used = 0;
  for (const item of items) {
    const text = cut(item.text, ITEM_CHARS);
    if (shown.length > 0 && used + text.length > maxChars) break;
    shown.push({ ...item, text });
    used += text.length;
  }
  return { shown, omitted: items.length - shown.length };
}

/**
 * Shortens tool results, oldest first, until the rest fits. The latest one stays whole, because
 * the model just asked for it. What people wrote is never shortened. The run keeps its full
 * messages, and only this step reads the short ones.
 */
export function fitContext(
  messages: readonly ChatMessage[],
  budget: number,
): { messages: ChatMessage[]; tokens: number; shortened: number } {
  let tokens = messages.reduce((total, message) => total + messageTokens(message), 0);
  let shortened = 0;

  const fitted = (result: ToolResult): ToolResult => {
    const { brief, output } = result;
    if (tokens <= budget || brief === undefined || brief.length >= output.length) return result;
    tokens += estimateTokens(brief) - estimateTokens(output);
    shortened += 1;
    return { ...result, output: brief };
  };

  // Messages after the latest read are small and have no short version.
  const latestRead = messages.findLastIndex(
    (message) =>
      message.role === 'tool' && message.results.some(({ brief }) => brief !== undefined),
  );
  const view = messages.map((message, index) =>
    message.role === 'tool' && index < latestRead
      ? { ...message, results: message.results.map(fitted) }
      : message,
  );
  return { messages: view, tokens, shortened };
}

function messageTokens(message: ChatMessage): number {
  switch (message.role) {
    case 'user':
      return estimateTokens(message.content);
    case 'assistant':
      return tokensIn(message.toolCalls.map(({ name, input }) => name + JSON.stringify(input)));
    case 'tool':
      return tokensIn(message.results.map(({ output }) => output));
  }
}

const tokensIn = (texts: readonly string[]): number =>
  texts.reduce((total, text) => total + estimateTokens(text), 0);

/** An estimate of about four characters per token, so we don't need a tokenizer. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);
