/** Gives `onFrame` the meeting's audio, 20 ms at a time. */
export async function listen(context, onFrame) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  await context.audioWorklet.addModule('/page/audio/capture.js');
  const capture = new AudioWorkletNode(context, 'capture');
  capture.port.onmessage = ({ data }) => onFrame(data);
  context.createMediaStreamSource(stream).connect(capture);
  if (context.state === 'suspended') await context.resume();
}
