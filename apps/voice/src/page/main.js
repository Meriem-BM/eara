import { createDetector } from './audio/detector.js';
import { listen } from './audio/microphone.js';
import { createSpeaker } from './audio/speaker.js';
import { animateOrb } from './orb/orb.js';

// Eara's camera in the meeting, opened by the Recall bot: sends the meeting's audio to the
// voice worker and plays Eara's voice. Talk over Eara is noticed here, on the audio itself: the
// platform reports it late. Eara gets quieter at once, and the worker says if it should stop.

const SAMPLE_RATE = 16_000;
/** Sound over Eara for this long may be an interruption. Anything shorter is an "mm". */
const INTERRUPTION_MS = 500;

const view = document.body.dataset;
const context = new AudioContext({ sampleRate: SAMPLE_RATE });
const socket = connect();

const speaker = createSpeaker(context, {
  onState: (state) => {
    view.state = state;
  },
  onPlayback: (event) => report({ kind: 'playback', event }),
  onPlayed: (id) => report({ kind: 'played', id }),
});

let reported = false;
const detector = createDetector({
  onStart: () => {
    reported = false;
    speaker.yieldToRoom();
  },
  onTalking: (voicedMs) => {
    if (reported || !speaker.isPlaying() || voicedMs < INTERRUPTION_MS) return;
    reported = true;
    report({ kind: 'talkedOver', voicedMs });
  },
  onEnd: () => speaker.resume(),
});

socket.onopen = () =>
  listen(context, (frame) => {
    detector.hear(frame);
    send(toPcm(frame));
  });

socket.onmessage = ({ data }) => {
  if (data instanceof ArrayBuffer) speaker.receive(data);
  else obey(JSON.parse(data));
};

// The worker restarted or the network blinked: come back rather than sit mute.
socket.onclose = () => setTimeout(() => location.reload(), 1000);

animateOrb(view, speaker.loudness);

function connect() {
  const session = new URLSearchParams(location.search).get('session');
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${scheme}://${location.host}/page?session=${encodeURIComponent(session)}`;
  const opened = new WebSocket(url);
  opened.binaryType = 'arraybuffer';
  return opened;
}

function obey(message) {
  if (message.kind === 'burst') {
    speaker.expect();
    // After "one sec", Eara is looking something up until the answer starts.
    view.thinking = String(message.label === 'filler');
  }
  if (message.kind === 'mark') speaker.mark(message.id);
  if (message.kind === 'stop') {
    speaker.stop();
    view.thinking = 'false';
  }
}

function report(message) {
  send(JSON.stringify(message));
}

function send(data) {
  if (socket.readyState === WebSocket.OPEN) socket.send(data);
}

function toPcm(frame) {
  return Int16Array.from(frame, (sample) => Math.max(-1, Math.min(1, sample)) * 32_767);
}
