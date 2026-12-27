import { offeredChannels } from '@api/services/setup.ts';
import { describe, expect, it } from 'vitest';

describe('offeredChannels', () => {
  it('offers Telegram without the bot token, which only the worker has', () => {
    const offered = offeredChannels({
      TELEGRAM_BOT_USERNAME: 'eara_bot',
      TELEGRAM_WEBHOOK_SECRET: 'secret',
      CHANNEL_LINK_SECRET: 'secret',
    });

    expect(offered).toMatchObject({ telegram: true, discord: false });
  });
});
