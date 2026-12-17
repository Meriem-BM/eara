import type { ReactNode } from 'react';
import { KeyboardIcon } from '@web/components/icon-components/hire-icons.tsx';
import type { Phase } from './speech.ts';
import './voice.css';

const PHASES: Record<Phase, string> = {
  speaking: 'Asking',
  starting: 'Starting the microphone',
  listening: 'Listening',
};

interface VoiceBarProps {
  phase: Phase | null;
  heard: string;
  paused: boolean;
  togglePause(): void;
  type(): void;
}

export function VoiceBar({ phase, heard, paused, togglePause, type }: VoiceBarProps) {
  const status = paused ? 'Paused' : phase ? PHASES[phase] : 'Ready';
  const hint = paused ? 'Resume when you’re ready' : 'Speak after the question';
  return (
    <div className="mt-3.5 flex items-center gap-3 rounded-full bg-surface py-1.5 pr-1.5 pl-2 shadow-[0_0_0_1px_rgba(111,212,154,0.45),0_0_40px_-10px_rgba(111,212,154,0.35)]">
      <SoundBars moving={phase === 'listening'} />
      <span className="min-w-0 flex-1 truncate text-[15.5px]">
        <small className="block text-[11px] font-bold tracking-[0.06em] text-mint-ink uppercase">
          {status}
        </small>
        {heard || <span className="text-faint">{hint}</span>}
        {phase === 'listening' && (
          <span className="ml-0.5 inline-block h-4 w-0.5 animate-caret bg-ink align-[-3px]" />
        )}
      </span>
      <BarButton onClick={togglePause}>{paused ? 'Resume' : 'Pause'}</BarButton>
      <BarButton onClick={type}>
        <KeyboardIcon /> Type
      </BarButton>
    </div>
  );
}

function SoundBars({ moving }: { moving: boolean }) {
  return (
    <span
      className={`listen-orb grid size-10 shrink-0 place-items-center rounded-full bg-mint-ink/15 ${moving ? '' : 'listen-quiet'}`}
    >
      <span className="listen-bars flex h-5 items-center gap-0.75" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

function BarButton(props: { onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="inline-flex h-10 items-center gap-2 rounded-full bg-white/7 px-4 text-[13.5px] font-semibold transition hover:bg-white/12"
    >
      {props.children}
    </button>
  );
}
