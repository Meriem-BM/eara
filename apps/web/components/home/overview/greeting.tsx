import type { AssistantView, MemberView } from '@eara/core';
import { Connected } from '@web/components/ui/status.tsx';

interface GreetingProps {
  assistant: AssistantView;
  you: MemberView | undefined;
}

export function Greeting({ assistant, you }: GreetingProps) {
  const firstName = you?.name.split(' ')[0];
  return (
    <div className="mb-7">
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em]">
        {greetingAt(assistant.timezone)}
        {firstName && `, ${firstName}`}
      </h1>
      <p className="mt-0.5 text-muted">
        {assistant.name} is working for {assistant.company} · <Connected>Active</Connected>
      </p>
    </div>
  );
}

function greetingAt(timeZone: string): string {
  const format = new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone });
  const hour = Number(format.format(new Date()));
  if (hour < 5 || hour >= 18) return 'Good evening';
  return hour < 12 ? 'Good morning' : 'Good afternoon';
}
