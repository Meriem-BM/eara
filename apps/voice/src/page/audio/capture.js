/** 20 ms at 16 kHz. */
const FRAME_SAMPLES = 320;

// Runs on the browser's audio thread, which hands over 128 samples at a time.
class Capture extends AudioWorkletProcessor {
  frame = new Float32Array(FRAME_SAMPLES);
  filled = 0;

  process([[samples = []]]) {
    for (const sample of samples) {
      this.frame[this.filled] = sample;
      this.filled += 1;
      if (this.filled === FRAME_SAMPLES) {
        this.port.postMessage(this.frame);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);
