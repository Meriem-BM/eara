/// <reference lib="dom" />
import { dictate } from '@web/common/utils/speech.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

class Microphone {
  start = vi.fn();
  abort = vi.fn();
  onend = vi.fn();
  onerror = vi.fn();
  onresult = vi.fn();

  say(...parts: string[]) {
    this.onresult({ results: parts.map((transcript) => [{ transcript }]) });
  }
}

function setup() {
  const microphone = new Microphone();
  vi.stubGlobal('window', {
    webkitSpeechRecognition: class {
      constructor() {
        // biome-ignore lint/correctness/noConstructorReturn: the test keeps the one it made
        return microphone;
      }
    },
  });
  const heard = vi.fn();
  const ended = vi.fn();
  const stop = dictate({ language: 'fr', heard, ended });
  return { microphone, heard, ended, stop };
}

afterEach(() => vi.unstubAllGlobals());

describe('answering out loud', () => {
  it('keeps listening through pauses, and gives everything said so far', () => {
    const { microphone, heard } = setup();
    microphone.say('We make software');
    microphone.say('We make software', ' for dental clinics');
    expect(heard).toHaveBeenLastCalledWith('We make software for dental clinics');
    expect(microphone).toMatchObject({ lang: 'fr', continuous: true });
  });

  it('writes nothing more once it is stopped', () => {
    const { microphone, heard, ended, stop } = setup();
    stop();
    microphone.say('Late');
    microphone.onend();
    expect(microphone.abort).toHaveBeenCalledOnce();
    expect(heard).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('offers typing when the microphone is refused, and says so once', () => {
    const { microphone, ended } = setup();
    microphone.onerror({ error: 'not-allowed' });
    microphone.onend();
    expect(ended).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('type instead'));
  });
});
