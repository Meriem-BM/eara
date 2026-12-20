// @eara/channels: adapters that turn a source (an email, a Telegram update) into the
// messages memory takes, and reach the services behind them. No memory or storage: what
// they need from those is passed in.

export { mergeInvitation } from './calendar/merge.ts';
export { occurrencesBetween } from './calendar/occurrences.ts';
export type { DiscordClient, GatewaySocket } from './common/types/discord.ts';
export type { GoogleClient, NewEvent } from './common/types/google.ts';
export type { NewBot, RecallClient, VoiceConfig } from './common/types/recall.ts';
export type { ReceivedEmail, ResendClient } from './common/types/resend.ts';
export type { SlackApi, SlackOutcome, SlackSignIn } from './common/types/slack.ts';
export type { TelegramClient } from './common/types/telegram.ts';
export { type AnswerStyle, formatAnswer } from './common/utils/format-answer.ts';
export { signLinkCode, verifyLinkCode } from './common/utils/link-code.ts';
export { replyRef } from './common/utils/reaction.ts';
export { verifySvixWebhook } from './common/utils/svix.ts';
export { createDiscordAssistant } from './discord/assistant.ts';
export { createDiscordClient } from './discord/client.ts';
export { discordMessageOf, discordReactionOf } from './discord/events.ts';
export { runDiscordGateway } from './discord/gateway.ts';
export { createEaraMailbox, NOT_STARTED } from './email/mailbox/mailbox.ts';
export { createCalendarBooking } from './google/booking.ts';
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
export { createSlackAssistant } from './slack/assistant.ts';
export { createSlackApi, createSlackSignIn } from './slack/client.ts';
export { classifySlackEvent } from './slack/events.ts';
export { slackSignatureValid } from './slack/signature.ts';
export { createTelegramBot } from './telegram/bot.ts';
export { createTelegramClient } from './telegram/client.ts';
export { telegramReaction } from './telegram/reaction.ts';
export { TelegramUpdate } from './telegram/update.ts';
export { createRegistration } from './web/registration.ts';
