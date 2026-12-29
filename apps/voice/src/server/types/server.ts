import type { MeetingSession } from '@eara/channels';
import type { PageLink, PageMessage } from '../../common/messages.ts';

export interface MeetingHandle {
  page(link: PageLink): {
    audio(pcm: Uint8Array): void;
    message(message: PageMessage): void;
    closed(): void;
  };
  recallConnected(at: Date): void;
  recall(json: unknown): void;
  recallLost(): void;
  close(): void;
}

export interface VoiceServerOptions {
  port: number;
  sessionSecret: string;
  now: () => Date;
  /** A connection silent for two of these is closed. */
  pingEveryMs?: number;
  openMeeting(session: MeetingSession): MeetingHandle;
}
