import { z } from 'zod';

// The parts of a Telegram Bot API Update we use. Everything else is allowed through
// and ignored, so a new Telegram field never breaks the webhook.

const TelegramUser = z
  .object({
    id: z.number().int(),
    is_bot: z.boolean().optional(),
    first_name: z.string(),
    last_name: z.string().optional(),
    username: z.string().optional(),
  })
  .loose();
export type TelegramUser = z.infer<typeof TelegramUser>;

const ForwardOrigin = z
  .object({
    type: z.string(),
    date: z.number().int(),
    sender_user: TelegramUser.optional(),
    sender_user_name: z.string().optional(),
    sender_chat: z.object({ title: z.string().optional() }).loose().optional(),
    chat: z.object({ title: z.string().optional() }).loose().optional(),
  })
  .loose();
export type ForwardOrigin = z.infer<typeof ForwardOrigin>;

const TelegramMessage = z
  .object({
    message_id: z.number().int(),
    date: z.number().int(),
    chat: z
      .object({ id: z.number().int(), type: z.string(), title: z.string().optional() })
      .loose(),
    from: TelegramUser.optional(),
    text: z.string().optional(),
    forward_origin: ForwardOrigin.optional(),
  })
  .loose();

export const TelegramUpdate = z
  .object({ update_id: z.number().int(), message: TelegramMessage.optional() })
  .loose();
export type TelegramUpdate = z.infer<typeof TelegramUpdate>;
