export function FormError({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <p
      role="alert"
      className="animate-msg-in rounded-2xl bg-rose px-4 py-3 text-[14.5px] text-rose-ink"
    >
      {message}
    </p>
  );
}
