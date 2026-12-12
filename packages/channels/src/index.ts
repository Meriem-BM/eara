// @eara/channels: adapters that turn a source (an email, a Telegram update) into the
// messages memory takes. Pure apart from the Telegram client; no memory or storage.

export { addressFor, hashToken, newAddressToken, tokenOf } from './email/address.ts';
export { createEmailInbox, type EmailInboxDeps } from './email/inbox.ts';
export {
  type EmailOptions,
  type EmailPerson,
  type ParsedEmail,
  parseInboundEmail,
} from './email/parse.ts';
export { emailToInbound } from './email/to-inbound.ts';
export { createRecallClient, type NewBot, type RecallClient } from './recall/client.ts';
export { botIdOf, parseRecallEvent, type RoomEvent } from './recall/events.ts';
export {
  type MeetingSession,
  signMeetingSession,
  verifyMeetingSession,
} from './recall/session.ts';
export { type MeetingMeta, RecallTranscript, toTranscriptInput } from './recall/transcript.ts';
export {
  MeetingMetadata,
  transcriptReady,
  verifyRecallWebhook,
  type WebhookHeaders,
} from './recall/webhook.ts';
export {
  createTelegramBot,
  formatAnswer,
  type Handled,
  REPLIES,
  type TelegramBotDeps,
} from './telegram/bot.ts';
export { createTelegramClient, type TelegramClient } from './telegram/client.ts';
export { type LinkSubject, signLinkCode, verifyLinkCode } from './telegram/link-code.ts';
export {
  type CommandName,
  classifyUpdate,
  PRIVATE_CHAT_TITLE,
  type TelegramChat,
  type TelegramEvent,
} from './telegram/route-update.ts';
export { TelegramUpdate } from './telegram/update.ts';
