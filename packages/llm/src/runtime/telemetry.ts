import type { CallLog, CallLogger } from '@eara/prompts';

/** Each model call goes to the log, and to the watcher when there is one. */
export const logModelCalls =
  (watcher: { recordModelCall(call: CallLog): void } | null): CallLogger =>
  (call) => {
    logModelCallToConsole(call);
    watcher?.recordModelCall(call);
  };

export const logModelCallToConsole: CallLogger = (entry) => {
  console.log(JSON.stringify({ level: 'info', msg: 'model call', ...entry }));
};
