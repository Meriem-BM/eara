import { ApiError } from './api.ts';

/** One short sentence for a form, never the API's own wording. */
export function messageFor(error: unknown, byCode: Record<string, string> = {}): string {
  if (error instanceof ApiError) {
    const own = byCode[error.code];
    if (own !== undefined) return own;
    if (error.code === 'invalid_input') return 'Some fields look wrong. Check them and try again.';
    if (error.code === 'forbidden') return 'Only the person who hired the assistant can do this.';
  }
  return 'Something went wrong on our side. Try again in a moment.';
}
