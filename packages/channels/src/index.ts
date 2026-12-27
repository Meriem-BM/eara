// @eara/channels: where people talk to Eara. Each adapter turns a source (an email, a Slack
// message) into what memory takes, and sends the answer back. No memory or storage: what
// they need from those is passed in.

export { mergeInvitation } from './calendar/merge.ts';
export { occurrencesBetween } from './calendar/occurrences.ts';
export { type AnswerStyle, COULD_NOT_ANSWER, formatAnswer } from './common/formatters.ts';
export { replyRef, SENT_PRIVATELY } from './common/replies.ts';
export { signLinkCode, verifyLinkCode, verifySvixWebhook } from './common/signatures.ts';
export { createDiscordAssistant } from './discord/assistant.ts';
export { createDiscordClient, type DiscordClient } from './discord/client.ts';
export { discordMessageOf, discordReactionOf } from './discord/events.ts';
export { type GatewaySocket, runDiscordGateway } from './discord/gateway.ts';
export { newEmail } from './email/compose.ts';
export { createEaraMailbox, NOT_STARTED } from './email/mailbox.ts';
export {
  createResendClient,
  type ReceivedEmail,
  type ResendClient,
  receivedEmailId,
} from './email/resend.ts';
export type { ContactInbox } from './email/types.ts';
export {
  companyInvitation,
  createClerkInvitations,
  type SignUpInvitations,
  teamInvitation,
} from './onboarding/invitations.ts';
export { INTERVIEW } from './onboarding/questions.ts';
export { createRegistration } from './onboarding/registration.ts';
export { createInterviewStore } from './onboarding/store.ts';
export { createWebInterview } from './onboarding/web.ts';
export { meetingBot, type NewBot, type VoiceConfig } from './recall/bot.ts';
export { createRecallClient, type RecallClient } from './recall/client.ts';
export { botIdOf, neverGotIn, parseRecallEvent, transcriptReady } from './recall/events.ts';
export { createMeetingJoiner } from './recall/join.ts';
export { type MeetingSession, signMeetingSession, verifyMeetingSession } from './recall/session.ts';
export { toTranscriptInput } from './recall/transcript.ts';
export { createSlackAssistant, welcomeToSlack } from './slack/assistant.ts';
export { createSlackApi, type SlackApi } from './slack/client.ts';
export { createSlackSignIn, type SlackSignIn } from './slack/sign-in.ts';
export type { SlackOutcome } from './slack/types.ts';
export { classifySlackEvent, slackSignatureValid } from './slack/webhook.ts';
export { createTelegramBot } from './telegram/bot.ts';
export { createTelegramClient, type TelegramClient } from './telegram/client.ts';
export { telegramReaction } from './telegram/events.ts';
export { TelegramUpdate } from './telegram/update.ts';
