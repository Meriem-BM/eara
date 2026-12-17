// @eara/channels: adapters that turn a source (an email, a Telegram update) into the
// messages memory takes. Pure apart from the Telegram client; no memory or storage.

export {
  type Invitation,
  mergeInvitation,
  type Occurrence,
  occurrencesBetween,
  readInvitation,
} from './calendar/invitation.ts';
export { meetingLink } from './calendar/meeting-link.ts';
export { DONT_KNOW, formatAnswer } from './common/format-answer.ts';
export { type SvixHeaders, verifySvixWebhook } from './common/svix.ts';
export { addressFor, hashToken, newAddressToken, tokenOf } from './email/address.ts';
export { createEmailInbox, type EmailInboxDeps } from './email/inbox.ts';
export {
  CANT_SHARE_HERE,
  COULD_NOT_ANSWER,
  createEaraMailbox,
  type EaraMailboxDeps,
  type MailOutcome,
  type MailProgress,
  NOT_STARTED,
} from './email/mailbox/mailbox.ts';
export {
  type EmailOptions,
  type EmailPerson,
  forwardingOptions,
  type ParsedEmail,
  parseInboundEmail,
} from './email/parse.ts';
export { emailToInbound } from './email/to-inbound.ts';
export {
  CALENDAR_SCOPE,
  createGoogleClient,
  type GoogleClient,
  type GoogleEvent,
} from './google/client.ts';
export { type CalendarReaderDeps, createCalendarReader } from './google/reader.ts';
export { readState, type StateSubject, signState } from './google/state.ts';
export {
  answeredInterview,
  currentExample,
  currentQuestion,
  INTERVIEW,
  type InterviewView,
} from './interview/interview.ts';
export { createRecallClient, type NewBot, type RecallClient } from './recall/client.ts';
export { botIdOf, parseRecallEvent, type RoomEvent } from './recall/events.ts';
export {
  type MeetingSession,
  signMeetingSession,
  verifyMeetingSession,
} from './recall/session.ts';
export { type MeetingMeta, RecallTranscript, toTranscriptInput } from './recall/transcript.ts';
export { MeetingMetadata, transcriptReady } from './recall/webhook.ts';
export {
  createResendClient,
  type ReceivedEmail,
  type ResendClient,
  type ResendClientOptions,
} from './resend/client.ts';
export { receivedEmailId } from './resend/webhook.ts';
export {
  createTelegramBot,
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
