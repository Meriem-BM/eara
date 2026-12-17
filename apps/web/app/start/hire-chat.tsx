'use client';

import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react';
import { AgentAvatar } from '../../components/agent-avatar.tsx';
import { OnboardingFrame } from '../../components/onboarding.tsx';
import { Arrow, Button, FormError } from '../../components/ui.tsx';
import { type FormState, hire } from './actions.ts';
import {
  type Answers,
  BRIEFING_CHOICES,
  type Field,
  hourLabel,
  LANGUAGES,
  languageLabel,
  type Question,
  questions,
  readHour,
  readLanguage,
  spokenAnswer,
} from './questions.ts';
import { ask, type Phase, supported } from './speech.ts';
import './hire.css';

// Ideas only: the founder names the assistant, nothing is assumed.
const NAME_IDEAS = ['Nova', 'Atlas', 'Sage'];
const empty: Answers = {
  yourName: '',
  companyName: '',
  assistantRole: '',
  language: '',
  briefingHour: '',
  assistantName: '',
};

/** The answer as the founder would say it back: labels, not codes. */
function shown(field: Field, value: string) {
  if (field === 'language') return languageLabel(value);
  if (field === 'briefingHour') return hourLabel(value);
  return value;
}

function read(question: Question, text: string) {
  if (question.kind === 'language') return readLanguage(text);
  if (question.kind === 'hour') return readHour(text);
  return spokenAnswer(question, text);
}

function problem(question: Question) {
  if (question.kind === 'language') return 'Pick one of the languages above.';
  if (question.kind === 'hour')
    return 'Give a time on the hour, like 8 or 9am, or say “no briefing”.';
  return `Keep it under ${question.limit} characters.`;
}

/** Quick answers offered under each question. */
function suggestions(question: Question, yourName: string): { label: string; value: string }[] {
  switch (question.field) {
    case 'yourName':
      return yourName ? [{ label: yourName, value: yourName }] : [];
    case 'assistantRole':
      return [{ label: 'Chief of Staff', value: 'Chief of Staff' }];
    case 'language':
      return LANGUAGES.map((language) => ({ label: language.label, value: language.code }));
    case 'briefingHour':
      return BRIEFING_CHOICES.map((hour) => ({ label: hourLabel(hour), value: hour }));
    case 'assistantName':
      return NAME_IDEAS.map((idea) => ({ label: idea, value: idea }));
    default:
      return [];
  }
}

const phaseLabel: Record<Phase, string> = {
  speaking: 'Asking',
  starting: 'Starting the microphone',
  listening: 'Listening',
};

export function HireChat({ yourName }: { yourName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(hire, { error: null });
  const [answers, setAnswers] = useState(empty);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'type' | 'speak'>('type');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<Phase | null>(null);
  const [heard, setHeard] = useState('');
  const [paused, setPaused] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  // The browser knows where the founder is; the server doesn't.
  const [timezone, setTimezone] = useState('UTC');
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const name = answers.assistantName.trim();
  const question = questions[step];

  useEffect(() => {
    setCanSpeak(supported());
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  function answer(text: string) {
    if (!question) return false;
    const value = read(question, text);
    if (value === null) {
      setError(problem(question));
      return false;
    }
    setAnswers((current) => ({ ...current, [question.field]: value }));
    setStep((current) => current + 1);
    setDraft('');
    setHeard('');
    setError('');
    return true;
  }
  // The voice turn outlives a render; it must always answer through the latest state.
  const latest = useRef(answer);
  latest.current = answer;

  const listening = mode === 'speak' && !paused && question !== undefined;
  useEffect(() => {
    if (!listening || !question) return;
    setHeard('');
    const stop = ask({
      prompt: question.prompt,
      phase: setPhase,
      preview: setHeard,
      answer: (text) => {
        setPhase(null);
        if (!latest.current(text)) setPaused(true);
      },
      fail: (message) => {
        setPhase(null);
        setError(message);
        setPaused(true);
      },
    });
    return () => {
      stop();
      setPhase(null);
    };
  }, [listening, question]);

  // Stop listening when the founder leaves the tab.
  useEffect(() => {
    const away = () => document.hidden && setPaused(true);
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);

  // Keep the newest message in view; these are what add or grow one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the effect runs because they changed.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [step, mode, error, heard]);

  function choose(next: 'type' | 'speak') {
    setError('');
    setPaused(false);
    setMode(next);
    if (next === 'type') window.setTimeout(() => input.current?.focus(), 0);
  }

  function startOver() {
    setAnswers(empty);
    setStep(0);
    setMode('type');
    setError('');
  }

  return (
    <OnboardingFrame step={1} fill>
      <div className="mx-auto flex min-h-0 w-full max-w-[560px] flex-1 flex-col pb-6">
        <div className="min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,#000_48px)] [scrollbar-width:none]">
          <div
            className="flex min-h-full flex-col justify-end gap-3.5 pt-12 pb-2"
            aria-live="polite"
          >
            <Said who="Your new teammate">
              Hi, I’m your company’s new AI teammate. Before I start, I need six quick answers, and
              you’ll name me at the end. Type them below, or use the mic to answer out loud.
            </Said>
            {questions.slice(0, step + 1).map((asked, index) => (
              <div key={asked.field} className="grid gap-3.5">
                <Said>
                  {asked.prompt}
                  {index === step && phase === 'speaking' && (
                    <span className="mt-1 flex items-center gap-1.5 text-[12.5px] text-faint">
                      <SpeakerIcon /> Reading aloud
                    </span>
                  )}
                </Said>
                {index < step && <Mine>{shown(asked.field, answers[asked.field])}</Mine>}
              </div>
            ))}
            {question && (
              <Chips
                items={suggestions(question, yourName)}
                pick={(value) => {
                  if (answer(value)) setPaused(false);
                }}
              />
            )}
            {!question && (
              <>
                <Said>That’s everything. Check it over, and hire me when it looks right.</Said>
                <form action={action} className="ml-11">
                  <Summary
                    answers={answers}
                    timezone={timezone}
                    change={(field, value) =>
                      setAnswers((current) => ({ ...current, [field]: value }))
                    }
                  />
                  <input type="hidden" name="timezone" value={timezone} />
                  <input type="hidden" name="assistantName" value={name} />
                  {(
                    [
                      'yourName',
                      'companyName',
                      'assistantRole',
                      'language',
                      'briefingHour',
                    ] as const
                  ).map((field) => (
                    <input key={field} type="hidden" name={field} value={answers[field]} />
                  ))}
                  <FormError message={state.error} />
                  <div className="mt-4 flex items-center gap-1.5">
                    <Button pending={pending}>
                      {pending ? 'Setting up…' : `Hire ${name || 'your teammate'}`}
                      {pending ? null : <Arrow />}
                    </Button>
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={pending}
                      onClick={startOver}
                    >
                      Start over
                    </button>
                  </div>
                </form>
              </>
            )}
            <div ref={end} />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-center text-[13.5px] text-rose-ink">
            {error}
          </p>
        )}

        {mode === 'type' && question && (
          <form
            className="mt-3.5 flex items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)] focus-within:shadow-[0_0_0_1px_rgba(255,255,255,0.3)]"
            onSubmit={(event) => {
              event.preventDefault();
              answer(draft);
            }}
          >
            <input
              ref={input}
              // biome-ignore lint/a11y/noAutofocus: the page is this one question; answering is the only thing to do.
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={question.limit}
              aria-label="Your answer"
              placeholder={
                question.kind === 'language'
                  ? 'Or type the language…'
                  : question.kind === 'hour'
                    ? 'Or type a time, like 8am…'
                    : 'Type your answer…'
              }
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
            />
            {canSpeak && (
              <button
                type="button"
                aria-label="Answer by voice"
                onClick={() => choose('speak')}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-white/7 transition hover:bg-white/12"
              >
                <MicIcon />
              </button>
            )}
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim()}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden="true">
                <path
                  d="M12 19V5M6 11l6-6 6 6"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </form>
        )}

        {mode === 'speak' && question && (
          <div className="mt-3.5 flex items-center gap-3 rounded-full bg-surface py-1.5 pr-1.5 pl-2 shadow-[0_0_0_1px_rgba(111,212,154,0.45),0_0_40px_-10px_rgba(111,212,154,0.35)]">
            <span
              className={`listen-orb grid size-10 shrink-0 place-items-center rounded-full bg-mint-ink/15 ${phase === 'listening' ? '' : 'listen-quiet'}`}
            >
              <span className="listen-bars flex h-5 items-center gap-[3px]" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </span>
            <span className="min-w-0 flex-1 truncate text-[15.5px]">
              <small className="block text-[11px] font-bold tracking-[0.06em] text-mint-ink uppercase">
                {paused ? 'Paused' : phase ? phaseLabel[phase] : 'Ready'}
              </small>
              {heard || (
                <span className="text-faint">
                  {paused ? 'Resume when you’re ready' : 'Speak after the question'}
                </span>
              )}
              {phase === 'listening' && (
                <span className="ml-0.5 inline-block h-4 w-0.5 animate-caret bg-ink align-[-3px]" />
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setError('');
                setPaused(!paused);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white/7 px-4 text-[13.5px] font-semibold transition hover:bg-white/12"
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => choose('type')}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white/7 px-4 text-[13.5px] font-semibold transition hover:bg-white/12"
            >
              <KeyboardIcon /> Type
            </button>
          </div>
        )}

        {question && (
          <p className="mt-2.5 text-center text-[12.5px] text-faint">
            Question {step + 1} of {questions.length}
            {mode === 'speak' && ' · Voice works in English'}
          </p>
        )}
      </div>
    </OnboardingFrame>
  );
}

/** The assistant speaking: plain text beside its avatar, like a colleague, not a bubble. */
function Said({ who, children }: { who?: string; children: ReactNode }) {
  return (
    <div className="flex animate-msg-in items-start gap-3">
      <AgentAvatar size={32} />
      <div className="max-w-[460px] pt-1 text-[16px] leading-[1.55]">
        {who && <span className="block text-[13px] font-semibold text-faint">{who}</span>}
        {children}
      </div>
    </div>
  );
}

function Mine({ children }: { children: ReactNode }) {
  return (
    <div className="flex animate-msg-in justify-end">
      <p className="max-w-[340px] rounded-[18px] rounded-br-md bg-[#2e3442] px-4 py-2.5 text-[15.5px] leading-snug">
        {children}
      </p>
    </div>
  );
}

function Chips(props: {
  items: { label: string; value: string }[];
  pick: (value: string) => void;
}) {
  if (props.items.length === 0) return null;
  return (
    <div className="ml-11 flex animate-msg-in flex-wrap gap-2">
      {props.items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => props.pick(item.value)}
          className="rounded-full px-3.5 py-2 text-[14px] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)] transition hover:bg-white/6 hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

const rows: { field: Field; label: string }[] = [
  { field: 'assistantName', label: 'Name' },
  { field: 'assistantRole', label: 'Role' },
  { field: 'companyName', label: 'Company' },
  { field: 'yourName', label: 'Works for' },
  { field: 'language', label: 'Language' },
  { field: 'briefingHour', label: 'Briefing' },
];

/** Everything the founder said, once, with each line editable in place. */
function Summary(props: {
  answers: Answers;
  timezone: string;
  change: (field: Field, value: string) => void;
}) {
  const [editing, setEditing] = useState<Field | null>(null);
  return (
    <div className="animate-msg-in overflow-hidden rounded-[20px] bg-surface shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
      <dl className="divide-y divide-line">
        {rows.map(({ field, label }) => {
          const value = props.answers[field];
          return (
            <div key={field} className="flex min-h-[48px] items-center gap-3 px-4.5 py-1.5">
              <dt className="w-[92px] shrink-0 text-[14.5px] text-muted">{label}</dt>
              <dd className="min-w-0 flex-1 text-[14.5px] font-semibold">
                {editing === field ? (
                  <Editor
                    field={field}
                    value={value}
                    change={(next) => props.change(field, next)}
                  />
                ) : (
                  <span className="block truncate">
                    {shown(field, value)}
                    {field === 'briefingHour' && value !== 'none' && (
                      <span className="font-normal text-muted"> · {props.timezone}</span>
                    )}
                  </span>
                )}
              </dd>
              <button
                type="button"
                onClick={() => setEditing(editing === field ? null : field)}
                className="shrink-0 rounded-full px-2.5 py-1 text-[13px] text-faint transition hover:bg-white/6 hover:text-ink"
              >
                {editing === field ? 'Done' : 'Edit'}
              </button>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function Editor(props: { field: Field; value: string; change: (value: string) => void }) {
  const style =
    'h-9 w-full rounded-lg bg-surface-2 px-3 text-[14.5px] font-semibold outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]';
  if (props.field === 'language') {
    return (
      <select
        aria-label="Language"
        className={style}
        value={props.value}
        onChange={(event) => props.change(event.target.value)}
      >
        {LANGUAGES.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label}
          </option>
        ))}
      </select>
    );
  }
  if (props.field === 'briefingHour') {
    return (
      <select
        aria-label="Briefing time"
        className={style}
        value={props.value}
        onChange={(event) => props.change(event.target.value)}
      >
        {Array.from({ length: 24 }, (_, hour) => String(hour)).map((hour) => (
          <option key={hour} value={hour}>
            {hourLabel(hour)}
          </option>
        ))}
        <option value="none">No briefing</option>
      </select>
    );
  }
  const question = questions.find((asked) => asked.field === props.field);
  return (
    <input
      aria-label="New value"
      // biome-ignore lint/a11y/noAutofocus: the founder just asked to edit this line.
      autoFocus
      required
      maxLength={question?.limit ?? 120}
      className={style}
      value={props.value}
      onChange={(event) => props.change(event.target.value)}
    />
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5 11a7 7 0 0 0 14 0M12 18v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function KeyboardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[17px]" fill="none" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M8 15h8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" aria-hidden="true">
      <path
        d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
