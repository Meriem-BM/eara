import type { LogFields } from '@eara/config';
import type { VoiceEvent } from '@eara/voice';

type MeetingEvent =
  | VoiceEvent
  | 'page connected'
  | 'model call failed'
  | 'room lookup failed'
  | 'memory off'
  | 'asked who is here'
  | 'who is here was answered'
  | 'could not ask who is here'
  | 'missed the start'
  | 'recall connection lost'
  | 'chat post failed'
  | 'no meeting time left'
  | 'meeting time check failed';

export type MeetingLog = (event: MeetingEvent, fields?: LogFields) => void;
