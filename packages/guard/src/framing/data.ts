// Untrusted text in a prompt, inside a tag, so the model reads it as data. As JSON with "<" and ">"
// escaped, so nothing in it can close its tag or open another.

const NAME = /^[a-z][a-z0-9_-]*$/i;

/** One line of JSON that can't open or close a tag: for a value the prompt names inline ("Asker: …"). */
export const asJson = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

function checkedName(name: string): string {
  if (!NAME.test(name)) throw new Error('A tag or attribute name is letters, digits, "_" or "-"');
  return name;
}

/** `<tag>\n<value as JSON>\n</tag>`. Attributes are numbers or plain words, written as given. */
export function asData(
  tag: string,
  value: unknown,
  attributes: Readonly<Record<string, number | string>> = {},
): string {
  const name = checkedName(tag);
  const attrs = Object.entries(attributes)
    .map(([key, attr]) => ` ${checkedName(key)}=${asJson(String(attr))}`)
    .join('');
  return `<${name}${attrs}>\n${asJson(value)}\n</${name}>`;
}
