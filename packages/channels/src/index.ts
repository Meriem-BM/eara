// @eara/channels: adapters that turn a source (an email, a Telegram update) into the
// messages memory takes, and reach the services behind them. No memory or storage: what
// they need from those is passed in.

export { mergeInvitation } from './calendar/merge.ts';
export { occurrencesBetween } from './calendar/occurrences.ts';
export type { GoogleClient } from './common/types/google.ts';
export type { NewBot, RecallClient, VoiceConfig } from './common/types/recall.ts';
export type { ReceivedEmail, ResendClient } from './common/types/resend.ts';
export type { TelegramClient } from './common/types/telegram.ts';
export { formatAnswer } from './common/utils/format-answer.ts';
export { verifySvixWebhook } from './common/utils/svix.ts';
export { addressFor, hashToken, newAddressToken } from './email/forwarding/address.ts';
export { createEmailInbox } from './email/forwarding/inbox.ts';
export { createEaraMailbox, NOT_STARTED } from './email/mailbox/mailbox.ts';
export { createGoogleClient } from './google/client.ts';
export { createCalendarReader } from './google/reader.ts';
export { readState, signState } from './google/state.ts';
export { INTERVIEW } from './interview/questions.ts';
export { createInterviewStore } from './interview/store.ts';
export { createWebInterview } from './interview/web.ts';
export { meetingBot } from './recall/bot.ts';
export { createRecallClient } from './recall/client.ts';
export { botIdOf, parseRecallEvent } from './recall/events.ts';
export {
  type MeetingSession,
  signMeetingSession,
  verifyMeetingSession,
} from './recall/session.ts';
export { toTranscriptInput } from './recall/transcript.ts';
export { transcriptReady } from './recall/webhook.ts';
export { createResendClient } from './resend/client.ts';
export { receivedEmailId } from './resend/webhook.ts';
export { createTelegramBot } from './telegram/bot.ts';
export { createTelegramClient } from './telegram/client.ts';
export { signLinkCode, verifyLinkCode } from './telegram/link-code.ts';
export { TelegramUpdate } from './telegram/update.ts';
export { createRegistration } from './web/registration.ts';
