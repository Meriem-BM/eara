/// <reference lib="dom" />
import { questions, readHour, readLanguage, spokenAnswer } from '@web/app/start/questions.ts';
import { ask, supported } from '@web/app/start/speech.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

class Microphone {
  start = vi.fn();
  abort = vi.fn();
  onend = vi.fn();
  onerror = vi.fn();
  onstart = vi.fn();
  onresult = vi.fn();

  say(transcript: string, isFinal = true) {
    this.onresult({ results: { 0: { isFinal, 0: { transcript } } } });
  }
}

function setup() {
  const cancel = vi.fn();
  class Prompt {
    onend = vi.fn();
  }
  const speak = vi.fn<(prompt: Prompt) => void>();
  const devices: Microphone[] = [];
  vi.stubGlobal('SpeechSynthesisUtterance', Prompt);
  vi.stubGlobal('window', {
    setTimeout,
    clearTimeout,
    webkitSpeechRecognition: class extends Microphone {
      constructor() {
        super();
        devices.push(this);
      }
    },
    speechSynthesis: { speak, cancel },
    SpeechSynthesisUtterance: Prompt,
  });
  const turn = {
    prompt: 'Company?',
    phase: vi.fn(),
    preview: vi.fn(),
    answer: vi.fn(),
    fail: vi.fn(),
  };
  const stop = ask(turn);
  const prompt = speak.mock.calls[0]?.[0];
  if (!prompt) throw new Error('Missing spoken prompt');
  return { turn, stop, prompt, cancel, devices };
}

function question(field: string) {
  const found = questions.find((asked) => asked.field === field);
  if (!found) throw new Error(`No question for ${field}`);
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('voice setup', () => {
  it('waits for speech to finish before listening, then accepts only the final result once', () => {
    const { turn, devices, prompt } = setup();
    expect(supported()).toBe(true);
    expect(devices).toHaveLength(0);
    prompt.onend();
    const microphone = devices[0];
    if (!microphone) throw new Error('No microphone');
    microphone.onstart();
    microphone.say('Fern', false);
    expect(turn.preview).toHaveBeenCalledWith('Fern');
    expect(turn.answer).not.toHaveBeenCalled();
    microphone.say('Fernway');
    microphone.onend();
    microphone.onend();
    expect(turn.answer.mock.calls).toEqual([['Fernway']]);
    expect(turn.phase.mock.calls.flat()).toEqual(['speaking', 'starting', 'listening']);
  });
  it('never opens a microphone after switching to typing during the question', () => {
    const { prompt, stop, devices, cancel } = setup();
    stop();
    prompt.onend();
    expect(cancel).toHaveBeenCalledOnce();
    expect(devices).toHaveLength(0);
  });
  it('drops late results after pausing', () => {
    const { turn, devices, prompt, stop } = setup();
    prompt.onend();
    const microphone = devices[0];
    if (!microphone) throw new Error('No microphone');
    stop();
    microphone.say('Late');
    microphone.onend();
    expect(microphone.abort).toHaveBeenCalledOnce();
    expect(turn.preview).not.toHaveBeenCalled();
    expect(turn.answer).not.toHaveBeenCalled();
  });
  it('offers typing on permission refusal and ignores the trailing end event', () => {
    const { turn, devices, prompt } = setup();
    prompt.onend();
    const microphone = devices[0];
    if (!microphone) throw new Error('No microphone');
    microphone.onerror({ error: 'not-allowed' });
    microphone.onend();
    expect(turn.fail).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('type instead'));
    expect(turn.answer).not.toHaveBeenCalled();
  });
  it('stops a stalled microphone without saving a partial result', () => {
    vi.useFakeTimers();
    const { turn, devices, prompt } = setup();
    prompt.onend();
    const microphone = devices[0];
    if (!microphone) throw new Error('No microphone');
    microphone.say('Incomplete', false);
    vi.advanceTimersByTime(20000);
    expect(microphone.abort).toHaveBeenCalledOnce();
    expect(turn.fail).toHaveBeenCalledOnce();
    expect(turn.answer).not.toHaveBeenCalled();
  });
  it('keeps punctuation within names and rejects empty and oversized answers', () => {
    expect(spokenAnswer(question('yourName'), '  A.J. Smith. ')).toBe('A.J. Smith');
    expect(spokenAnswer(question('companyName'), '...')).toBeNull();
    expect(spokenAnswer(question('assistantName'), 'x'.repeat(41))).toBeNull();
  });

  it('reads briefing times on the hour, and nothing else', () => {
    expect(readHour('Eight in the morning')).toBe('8');
    expect(readHour('8am')).toBe('8');
    expect(readHour('08:00')).toBe('8');
    expect(readHour('7 pm')).toBe('19');
    expect(readHour('noon')).toBe('12');
    expect(readHour('No briefing, thanks')).toBe('none');
    expect(readHour('8:30')).toBeNull();
    expect(readHour('sometime early')).toBeNull();
  });

  it('reads a language by name, its own name or its code', () => {
    expect(readLanguage('French please')).toBe('fr');
    expect(readLanguage('Español')).toBe('es');
    expect(readLanguage('de')).toBe('de');
    expect(readLanguage('Klingon')).toBeNull();
  });
});
