import { createMeetingJoiner } from '@eara/channels';
import type { AssistantStore, Clock, TeamStore } from '@eara/core';
import {
  createCalendarBooking,
  createCalendarReader,
  createGithubReader,
  createGithubWriter,
} from '@eara/integrations';
import type { Database } from '@eara/storage';
import type { WorkerEnv } from './config/env.ts';
import { connectCalendar } from './services/calendar.ts';
import { connectDiscord } from './services/discord.ts';
import { connectGithub } from './services/github.ts';
import { connectRecall, voiceConfig } from './services/recall.ts';
import { connectResend } from './services/resend.ts';
import { connectSlack } from './services/slack.ts';
import { connectTelegram } from './services/telegram.ts';
import { connectWeb } from './services/web.ts';

export type Services = ReturnType<typeof connectServices>;

interface ServiceDeps {
  db: Database;
  assistants: AssistantStore;
  team: TeamStore;
  clock: Clock;
}

/** Every outside service the worker uses. One whose settings are missing is null. */
export function connectServices(env: WorkerEnv, { db, assistants, team, clock }: ServiceDeps) {
  const resend = connectResend(env);
  const recall = connectRecall(env);
  const voice = voiceConfig(env);
  const github = connectGithub(env, db, clock);
  const google = connectCalendar(env, db);
  const calendarDeps = google && {
    ...google,
    assistants,
    clock,
    team,
    assistantAddress: resend?.address ?? null,
  };

  return {
    telegram: connectTelegram(env),
    slack: connectSlack(env, db),
    discord: connectDiscord(env),
    web: connectWeb(env),
    resend,
    recall,
    voice,
    github: github && createGithubReader(github),
    githubChanges: github && createGithubWriter(github),
    calendar: calendarDeps && createCalendarReader(calendarDeps),
    calendarBooking: calendarDeps && createCalendarBooking(calendarDeps),
    meetings: recall && voice && createMeetingJoiner({ ...voice, recall, assistants, clock }),
  };
}
