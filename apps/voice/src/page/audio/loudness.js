/** Root mean square of the samples: 0 is silence, 1 the loudest there is. */
export function loudnessOf(samples) {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}
