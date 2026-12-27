import { z } from 'zod';
import { AssistantProfile } from '../domain/assistant.ts';
import { Role } from '../domain/conversation/people.ts';

// What the web app's onboarding sends and gets back: the interview, sign-up, the
// invite link and joining.

export const InterviewQuestion = z.object({
  /** What its answer is about, in a few words. */
  topic: z.string(),
  question: z.string(),
  /** An example answer, shown as a hint. */
  example: z.string(),
  /** What the owner answered. Null for anyone else, and a week after Eara read it. */
  answer: z.string().nullable(),
});
export type InterviewQuestion = z.infer<typeof InterviewQuestion>;

/** Where the company interview is, for the web app. */
export const InterviewStatus = z.object({
  /** The question to answer now. As many as there are questions once it's over. */
  step: z.number().int().min(0),
  questions: z.array(InterviewQuestion).min(1),
  active: z.boolean(),
  /** Only the owner answers. */
  canAnswer: z.boolean(),
  /** What to ask Eara first. Null until the interview is over. */
  firstQuestion: z.string().nullable(),
});
export type InterviewStatus = z.infer<typeof InterviewStatus>;

/** An answer names the step it answers, so a double submit can't skip a question. */
export const InterviewAnswer = z
  .object({ step: z.number().int().min(0), text: z.string().trim().min(1).max(4000) })
  .strict();
export type InterviewAnswer = z.infer<typeof InterviewAnswer>;

const Name = z.string().trim().min(1).max(120);

/** Sign-up: the company, the founder's name, and the assistant they hire. */
export const NewWorkspace = z
  .object({
    companyName: Name,
    yourName: Name,
    assistant: AssistantProfile.pick({
      name: true,
      role: true,
      languages: true,
      timezone: true,
      briefingHour: true,
    }).strict(),
  })
  .strict();
export type NewWorkspace = z.infer<typeof NewWorkspace>;

export const WorkspaceCreated = z.object({ workspaceId: z.uuid() });
export type WorkspaceCreated = z.infer<typeof WorkspaceCreated>;

/** The companies the signed-in person belongs to. */
export const Memberships = z.array(
  z.object({
    workspaceId: z.uuid(),
    name: z.string(),
    role: Role,
  }),
);
export type Memberships = z.infer<typeof Memberships>;

/** The invite link's code. The web app builds the link from its own address. */
export const InviteView = z.object({ code: z.string().min(1), expiresAt: z.iso.datetime() });
export type InviteView = z.infer<typeof InviteView>;

/** Body of POST /invite/email: who gets the invite link. */
export const InviteByEmail = z.object({ email: z.email().max(254).toLowerCase() });
export type InviteByEmail = z.infer<typeof InviteByEmail>;

export const JoinBody = z.object({ yourName: Name }).strict();
export type JoinBody = z.infer<typeof JoinBody>;

/** GET /assistant, as the web app reads it: who the assistant is and where onboarding stands. */
export const AssistantView = AssistantProfile.pick({
  name: true,
  role: true,
  languages: true,
  timezone: true,
  briefingHour: true,
}).extend({
  /** Eara's one address, which every company writes to. Null when email isn't set up. */
  emailAddress: z.email().nullable(),
  company: z.string(),
  canEdit: z.boolean(),
  hired: z.boolean(),
  interview: z.object({ step: z.number().int(), active: z.boolean() }),
});
export type AssistantView = z.infer<typeof AssistantView>;

/** POST /channels/telegram/link: open the bot in a private chat, or add it to a group. */
export const TelegramLink = z.object({ url: z.url(), groupUrl: z.url() });
export type TelegramLink = z.infer<typeof TelegramLink>;

/** POST /channels/discord/link: the code to send the bot, and the link that adds it to a server. */
export const DiscordLink = z.object({ code: z.string().min(1), addUrl: z.url() });
export type DiscordLink = z.infer<typeof DiscordLink>;
