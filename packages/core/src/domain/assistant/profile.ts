import { z } from 'zod';

// The assistant a workspace hired: who it is to the people it works with. It is
// always an AI, whatever it's called.

/** A timezone Intl knows, e.g. Europe/Paris. */
const Timezone = z.string().refine(
  (zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  },
  { message: 'not a known timezone' },
);

/** One line of text: it goes into email headers, so no line breaks or control characters. */
const Line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^\P{Cc}+$/u, 'no control characters');

export const AssistantProfile = z.object({
  name: Line(40),
  role: Line(80),
  /** The member it reports to: the person it briefs and works for first. */
  reportsTo: z.uuid().nullable(),
  /** ISO 639-1 codes; the first is the default for anyone who writes in another. */
  languages: z
    .array(z.string().regex(/^[a-z]{2}$/))
    .min(1)
    .max(5),
  /** Shapes its tone, never its rules. */
  personality: z.string().trim().max(300),
  /** Its own address, lowercase; null until it has one. */
  emailAddress: z.email().toLowerCase().nullable(),
  timezone: Timezone,
  /** The local hour of the daily briefing; null when there's none. */
  briefingHour: z.number().int().min(0).max(23).nullable(),
});
export type AssistantProfile = z.infer<typeof AssistantProfile>;

/** What a change may set: any of the fields. */
export const AssistantUpdate = AssistantProfile.partial();
export type AssistantUpdate = z.infer<typeof AssistantUpdate>;

/** The assistant a workspace has until it changes it. */
export const DEFAULT_ASSISTANT: AssistantProfile = {
  name: 'Eara',
  role: 'Executive Assistant',
  reportsTo: null,
  languages: ['en'],
  personality: '',
  emailAddress: null,
  timezone: 'UTC',
  briefingHour: null,
};

/** Where the founder is in the onboarding interview: the next question, and whether it's running. */
export interface InterviewState {
  step: number;
  active: boolean;
}

/** The assistant as its workspace sees it: the profile, plus the names it goes by. */
export interface Assistant extends AssistantProfile {
  company: string;
  reportsToName: string | null;
  interview: InterviewState;
  /** Whether the asker owns the workspace, so may change the assistant and run the interview. */
  canEdit: boolean;
  /** Whether the owner hired it yet; until then it's the default assistant. */
  hired: boolean;
}

/** Who the agent is to the people it talks to: the assistant its workspace hired. */
export interface AssistantIdentity {
  name: string;
  role: string;
  company: string;
  /** The display name of the person it reports to, or null. */
  reportsTo: string | null;
  /** ISO 639-1 codes; the first is the fallback language. */
  languages: string[];
  personality: string;
}

export const identityOf = (assistant: Assistant): AssistantIdentity => ({
  name: assistant.name,
  role: assistant.role,
  company: assistant.company,
  reportsTo: assistant.reportsToName,
  languages: assistant.languages,
  personality: assistant.personality,
});
