export interface FormState {
  error: string | null;
  done: string | null;
}

export const IDLE: FormState = { error: null, done: null };
export const failed = (error: string): FormState => ({ error, done: null });
export const succeeded = (done: string): FormState => ({ error: null, done });

export const textOf = (form: FormData, name: string): string => String(form.get(name) ?? '');

/** Said when a form was shown for another company than the one open now. */
export const SWITCHED = 'You opened another company in another tab. Reload this page to go on.';
