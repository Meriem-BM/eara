import type { LogFields } from '@eara/config';

type MeetingEvent =
  | 'page connected'
  | 'floor open'
  | 'floor close'
  | 'stopped speaking'
  | 'address checked'
  | 'address check failed'
  | 'model call failed'
  | 'room lookup failed'
  | 'memory off'
  | 'background work ended'
  | 'background work failed'
  | 'recall connection lost'
  | 'chat post failed'
  | 'no meeting time left'
  | 'meeting time check failed';

export type MeetingLog = (event: MeetingEvent, fields?: LogFields) => void;
