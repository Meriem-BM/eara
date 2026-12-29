export interface SlackUser {
  name: string;
  /** Null for a bot, or when Slack doesn't share it. */
  email: string | null;
  bot: boolean;
}

/** A message as Slack lists it. `user` is null for a bot or app that isn't a person. */
interface SlackLine {
  user: string | null;
  text: string;
  ts: string;
}

/** What Eara does in a Slack, with that Slack's bot token. */
export interface SlackApi {
  user(token: string, userId: string): Promise<SlackUser>;
  channelName(token: string, channel: string): Promise<string | null>;
  /** Everyone in the channel, or null when there are more than `limit`. */
  members(token: string, channel: string, limit: number): Promise<string[] | null>;
  /** The message's ts, its id in the channel, or null when Slack's reply didn't say. */
  post(
    token: string,
    message: { channel: string; text: string; threadTs?: string },
  ): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(token: string, userId: string): Promise<string>;
  /**
   * The latest messages before `before`, oldest first: the thread's replies when
   * `threadTs` is set, else the channel's own.
   */
  history(
    token: string,
    channel: string,
    query: { before: string; threadTs?: string; limit: number },
  ): Promise<SlackLine[]>;
}
