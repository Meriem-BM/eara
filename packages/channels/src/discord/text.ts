import { z } from 'zod';

export const DiscordUser = z.object({
  id: z.string().min(1),
  username: z.string(),
  global_name: z.string().nullish(),
  bot: z.boolean().optional(),
});
export type DiscordUser = z.infer<typeof DiscordUser>;

/** The name people see, or the username of someone who set none. */
export const nameOf = (user: DiscordUser): string => user.global_name || user.username;

/** What a person sees in Discord: a mention is written `<@id>`, and becomes "@name". */
export function readableText(
  text: string,
  mentioned: readonly DiscordUser[],
  /** What Eara is called when it's the one mentioned. */
  eara?: { id: string; name: string },
): string {
  const names = new Map(mentioned.map((user) => [user.id, nameOf(user)]));
  if (eara !== undefined) names.set(eara.id, eara.name);
  // A role's mention, `<@&id>`, comes without its name and stays as it is.
  return text.replace(/<@!?([^<>&]+)>/g, (_code, id: string) => `@${names.get(id) ?? 'someone'}`);
}
