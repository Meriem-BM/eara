import { createTelegramClient, type TelegramClient } from '@eara/channels';
import type { WorkerEnv } from '../config/env.ts';

/** Sends replies and briefings. Null until the bot's token is set. */
export const connectTelegram = ({ TELEGRAM_BOT_TOKEN: token }: WorkerEnv): TelegramClient | null =>
  token ? createTelegramClient({ token, fetch }) : null;
