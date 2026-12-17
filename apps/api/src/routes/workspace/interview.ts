import {
  answeredInterview,
  currentExample,
  currentQuestion,
  INTERVIEW,
  type InterviewView,
} from '@eara/channels';
import {
  type AssistantStore,
  type Clock,
  type ConnectionDirectory,
  EaraError,
  type Ids,
  InterviewAnswer,
  type InterviewState,
  type InterviewStatus,
  type Scope,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../auth/scope.ts';
import { logInfo } from '../../common/log.ts';
import { parseJsonBody } from '../../validation/body.ts';

/** The interview's state, read and saved in the founder's scope: shared by Telegram and the web app. */
export function interviewOf(assistants: AssistantStore) {
  return {
    load: async (scope: Scope): Promise<InterviewView> => {
      const assistant = await assistants.get(scope);
      return {
        canEdit: assistant.canEdit,
        assistant: { name: assistant.name, role: assistant.role, company: assistant.company },
        state: assistant.interview,
      };
    },
    save: (scope: Scope, state: InterviewState) => assistants.setInterview(scope, state),
  };
}

/** Where the founder's web answers come in: one per workspace, made at sign-up. */
export const interviewRef = (workspaceId: string) => `interview:${workspaceId}`;

export interface InterviewDeps {
  assistants: AssistantStore;
  read: MemoryReader;
  write: MemoryWriter;
  connections: ConnectionDirectory;
  clock: Clock;
  ids: Ids;
}

const statusOf = (view: InterviewView): InterviewStatus => ({
  step: view.state.step,
  total: INTERVIEW.questions.length,
  question: currentQuestion(view.state),
  example: currentExample(view.state),
  active: view.state.active,
  canAnswer: view.canEdit,
});

/** GET /interview (any member), POST /interview/answer (the owner). */
export function interviewRoutes(deps: InterviewDeps): Hono<ScopeEnv> {
  const interview = interviewOf(deps.assistants);
  return new Hono<ScopeEnv>()
    .get('/interview', async (c) => c.json(statusOf(await interview.load(c.get('scope')))))
    .post('/interview/answer', async (c) => {
      const scope = c.get('scope');
      const body = await parseJsonBody(c, InterviewAnswer);
      const view = await interview.load(scope);
      if (!view.canEdit) throw new EaraError('forbidden', 'Only the owner answers the interview');
      const question = currentQuestion(view.state);
      if (question === null || body.step !== view.state.step) {
        throw new EaraError('conflict', 'That question was already answered');
      }
      const connection = await deps.connections.findConnection(
        'web',
        interviewRef(scope.workspaceId),
      );
      if (connection === null) throw new EaraError('not_found', 'No interview for this workspace');

      const founder = await deps.read.member(scope);
      const sender = {
        name: founder.displayName,
        handles: [{ kind: 'email' as const, value: c.get('email').toLowerCase() }],
      };
      await deps.write.bufferMessage(connection, {
        channel: 'web',
        threadExternalId: interviewRef(scope.workspaceId),
        title: 'Company interview',
        audience: [sender],
        sharedWithCompany: true,
        message: {
          externalId: deps.ids.uuid(),
          sender,
          at: deps.clock.now().toISOString(),
          text: `Q: ${question}\nA: ${body.text}`,
        },
      });
      // Only Telegram's /onboard turns the Telegram interview on: while it's on, the
      // founder's private messages there become company knowledge.
      const move = answeredInterview(view.state);
      const next = { step: move.next.step, active: view.state.active && move.next.active };
      await interview.save(scope, next);
      logInfo('interview answered', { step: body.step });
      return c.json(statusOf({ ...view, state: next }));
    });
}
