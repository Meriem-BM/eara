/** Shown at once while a page's data is on its way: the shape of a title and a box of rows. */
export function Loading() {
  return (
    <div role="status" className="w-full animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-8 w-56 rounded-lg bg-surface-2" />
      <div className="mt-3 h-4 w-80 max-w-full rounded bg-surface" />
      <div className="mt-9 h-44 rounded-2xl bg-surface" />
    </div>
  );
}
