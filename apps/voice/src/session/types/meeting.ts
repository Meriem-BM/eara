import type { MeetingSession } from '@eara/channels';
import type {
  AddressChecker,
  LiveTranscriber,
  Speaker,
  Telemetry,
  VoiceAnswerer,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { MeetingLog } from '../../common/types/log.ts';

export interface MeetingDeps {
  session: MeetingSession;
  botName: string;
  reader: MemoryReader;
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  transcriber: LiveTranscriber;
  speaker: Speaker;
  sendChat(botId: string, message: string): Promise<void>;
  leave(botId: string): Promise<void>;
  /** Whether the company has used all its meeting time for today. */
  timeIsUp(workspaceId: string): Promise<boolean>;
  log: MeetingLog;
  telemetry?: Pick<Telemetry, 'inMeeting' | 'recordSpokenAnswer'>;
}
