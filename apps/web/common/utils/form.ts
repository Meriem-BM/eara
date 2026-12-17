export interface FormState {
  error: string | null;
  done: string | null;
}

export const failed = (error: string): FormState => ({ error, done: null });
export const succeeded = (done: string): FormState => ({ error: null, done });

export const textOf = (form: FormData, name: string): string => String(form.get(name) ?? '');
