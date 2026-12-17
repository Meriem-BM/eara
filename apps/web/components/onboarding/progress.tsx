const STEPS = ['Assistant', 'Interview', 'Team', 'Telegram'];

export function Progress({ step }: { step: number }) {
  return (
    <div className="flex items-center">
      <span className="sr-only">
        Step {step} of {STEPS.length}
      </span>
      <div className="flex gap-1.5" aria-hidden="true">
        {STEPS.map((name, index) => (
          <span
            key={name}
            className={`h-1 w-6 rounded-full sm:w-7.5 ${index < step ? 'bg-ink' : 'bg-track'}`}
          />
        ))}
      </div>
    </div>
  );
}
