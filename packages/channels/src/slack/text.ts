// Slack writes people, channels and links in a code of its own (`<@U123>`, `<url|label>`)
// and escapes &, < and >. Eara reads and writes plain text, so both ways are translated here.

const CODE = /<([^<>]+)>/g;

/** What a person sees in Slack: names, plain links and real characters. */
export async function readableText(
  text: string,
  nameOf: (userId: string) => Promise<string>,
): Promise<string> {
  const names = new Map<string, string>();
  for (const [, userId = ''] of text.matchAll(/<@([^<>|]+)[^<>]*>/g)) {
    if (!names.has(userId)) names.set(userId, await nameOf(userId));
  }

  const readable = text.replace(CODE, (_code, inside: string) => {
    const bar = inside.indexOf('|');
    const target = bar === -1 ? inside : inside.slice(0, bar);
    const label = bar === -1 ? '' : inside.slice(bar + 1);

    if (target.startsWith('@')) return `@${names.get(target.slice(1))}`;
    if (target.startsWith('#')) return `#${label || target.slice(1)}`;
    // `!channel`, `!here`, or a team of people with its label.
    if (target.startsWith('!')) return label || `@${target.slice(1)}`;
    return label === '' || target.endsWith(label) ? label || target : `${label} (${target})`;
  });
  // The & comes last, so an escaped "&lt;" someone typed stays what they typed.
  return readable.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}

/** Text Slack shows as it is: a quoted `<!channel>` pings no one. */
export const escapedText = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
