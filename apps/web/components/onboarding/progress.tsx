const STEPS = ['Questions', 'Team', 'Meeting'] as const;

export type Step = (typeof STEPS)[number];

export function Progress({ step }: { step: Step }) {
  const current = STEPS.indexOf(step);
  return (
    <div className="flex items-center">
      <span className="sr-only">
        Step {current + 1} of {STEPS.length}: {step}
      </span>
      <div className="flex gap-1.5" aria-hidden="true">
        {STEPS.map((name, index) => (
          <span
            key={name}
            className={`h-1 w-6 rounded-full sm:w-7.5 ${index <= current ? 'bg-ink' : 'bg-track'}`}
          />
        ))}
      </div>
    </div>
  );
}
