import type { FormState } from '@web/common/utils/form.ts';

/** What came of a small form, in one line beside it. */
export function FormNote({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-[13.5px] text-rose-ink">
        {state.error}
      </p>
    );
  }
  if (!state.done) return null;
  return (
    <p role="status" className="text-[13.5px] text-mint-ink">
      {state.done}
    </p>
  );
}
