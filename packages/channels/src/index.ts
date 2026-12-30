// @eara/channels: where people talk to Eara. Each adapter turns an email or a message into what
// memory takes, and sends the answer back. What it needs from memory is passed in.

export { mergeInvitation } from './calendar/merge.ts';
export { occurrencesBetween } from './calendar/occurrences.ts';
export { COULD_NOT_ANSWER, formatAnswer } from './common/format-answer.ts';
export { signLinkCode, verifyLinkCode } from './common/link-code.ts';
export { SENT_PRIVATELY } from './common/place-answer.ts';
export { replyRef } from './common/reactions.ts';
export { verifySvixWebhook } from './common/svix-webhook.ts';
export { createDiscordAssistant } from './discord/assistant.ts';
export { createDiscordClient } from './discord/client.ts';
export { discordMessageOf, discordReactionOf } from './discord/events.ts';
export { runDiscordGateway } from './discord/gateway.ts';
export type { DiscordClient } from './discord/types/client.ts';
export type { GatewaySocket } from './discord/types/gateway.ts';
export { newEmail } from './email/compose.ts';
export { createEaraMailbox, NOT_STARTED } from './email/mailbox.ts';
export { createResendClient, receivedEmailId } from './email/resend.ts';
export type { ContactInbox } from './email/types/mailbox.ts';
export type { ReceivedEmail, ResendClient } from './email/types/resend.ts';
export { INTERVIEW } from './onboarding/constants/questions.ts';
export {
  companyInvitation,
  createClerkInvitations,
  type SignUpInvitations,
  teamInvitation,
} from './onboarding/invitations.ts';
export { createRegistration } from './onboarding/registration.ts';
export { createInterviewStore } from './onboarding/store.ts';
export { createWebInterview } from './onboarding/web.ts';
export { meetingBot } from './recall/bot.ts';
export { createRecallClient } from './recall/client.ts';
export { createMeetingJoiner } from './recall/join.ts';
export { parseRecallEvent } from './recall/live-events.ts';
export { type MeetingSession, signMeetingSession, verifyMeetingSession } from './recall/session.ts';
export { meetingTimeIsUp } from './recall/time-limit.ts';
export { toTranscriptInput } from './recall/transcript.ts';
export type { NewBot, VoiceConfig } from './recall/types/bot.ts';
export type { RecallClient } from './recall/types/client.ts';
export { botIdOf, leftMeeting, neverGotIn, transcriptReady } from './recall/webhooks.ts';
export { createSlackAssistant, welcomeToSlack } from './slack/assistant.ts';
export { createSlackApi } from './slack/client.ts';
export { createSlackSignIn, type SlackSignIn } from './slack/sign-in.ts';
export type { SlackApi } from './slack/types/client.ts';
export { classifySlackEvent, slackSignatureValid } from './slack/webhook.ts';
export { createTelegramBot } from './telegram/bot.ts';
export { createTelegramClient, type TelegramClient } from './telegram/client.ts';
export { telegramReaction } from './telegram/events.ts';
export { TelegramUpdate } from './telegram/update.ts';
