import { Soon } from '@web/components/ui/status.tsx';

/** What asking from your own agent will look like. */
export function Preview({ assistantName }: { assistantName: string }) {
  return (
    <section className="mt-7 flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_0_0_1px_var(--color-line)] sm:flex-row">
      <div className="flex items-center bg-sky bg-[radial-gradient(90%_90%_at_20%_10%,rgba(143,180,255,0.25),transparent_60%)] p-4.5 sm:w-75 sm:shrink-0">
        <div className="w-full rounded-xl bg-surface p-3 text-[12.5px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]">
          <p className="text-[11.5px] font-semibold text-faint">You · in Claude</p>
          <p className="mb-2 text-ink-2">What did we promise our biggest customer last week?</p>
          <p className="text-[11.5px] font-semibold text-faint">Claude · using {assistantName}</p>
          <p className="text-ink-2">
            A 10% discount if they renew by March 14, agreed in the pricing sync.
          </p>
        </div>
      </div>
      <div className="p-5.5">
        <h2 className="text-[17px] font-semibold">Ask from wherever you work</h2>
        <p className="mt-1.5 mb-3.5 max-w-115 leading-normal text-muted">
          Connect Claude, ChatGPT or Cursor to {assistantName}. They can read only what you can see,
          and never change anything.
        </p>
        <Soon />
      </div>
    </section>
  );
}
