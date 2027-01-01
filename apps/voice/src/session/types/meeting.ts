import type { Question } from '@eara/agent';
import type { MeetingSession } from '@eara/channels';
import type {
  AddressChecker,
  AgentReply,
  LiveTranscriber,
  Speaker,
  Telemetry,
  VoiceAnswerer,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { MeetingLog } from '../../common/types/log.ts';
import type { WhoIsThere } from '../../confirm.ts';

export interface MeetingDeps {
  session: MeetingSession;
  botName: string;
  reader: MemoryReader;
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  /** Takes on what is more than a quick answer, in the background. */
  askAgent(question: Question): Promise<AgentReply>;
  /** Asks whoever brought Eara if these people are who they say. True only on a yes. */
  askWhoIsThere(call: WhoIsThere, signal: AbortSignal): Promise<boolean>;
  transcriber: LiveTranscriber;
  speaker: Speaker;
  sendChat(botId: string, message: string): Promise<void>;
  leave(botId: string): Promise<void>;
  /** Whether the company has used all its meeting time for today. */
  timeIsUp(workspaceId: string): Promise<boolean>;
  log: MeetingLog;
  telemetry?: Pick<Telemetry, 'inMeeting' | 'recordSpokenAnswer'>;
}
