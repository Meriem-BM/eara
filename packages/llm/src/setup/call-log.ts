import type { CallLog, CallLogger } from '@eara/prompts';

/** Logs each model call, and tells everyone else who counts them. */
export const logModelCalls =
  (...watchers: Array<{ recordModelCall(call: CallLog): void } | null>): CallLogger =>
  (call) => {
    logModelCallToConsole(call);
    for (const watcher of watchers) watcher?.recordModelCall(call);
  };

export const logModelCallToConsole: CallLogger = (call) => {
  console.log(JSON.stringify({ level: 'info', msg: 'model call', ...call }));
};
