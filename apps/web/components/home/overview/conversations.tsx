import { Mail, MessageCircle } from 'lucide-react';
import type { AssistantView, RecentConversations } from '@eara/core';
import { dayLabel } from '@web/common/utils/time.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Character } from '@web/components/ui/character.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Hint } from '@web/components/ui/status.tsx';

type Conversation = RecentConversations[number];

interface ConversationsProps {
  assistant: AssistantView;
  conversations: RecentConversations;
}

/** What this person last asked. Nobody else sees it. */
export function Conversations({ assistant, conversations }: ConversationsProps) {
  const { name } = assistant;
  return (
    <Group title="Your recent conversations">
      {conversations.length === 0 && (
        <Row
          icon={<Character name="briefing" size={28} />}
          title="Nothing here yet"
          detail={`Ask ${name} something, and your conversations show up here. Only you see them.`}
        />
      )}
      {conversations.map(({ question, answer, origin, at }) => (
        <Row
          key={at}
          icon={<Origin origin={origin} />}
          title={<span className="line-clamp-1">{question}</span>}
          detail={<span className="line-clamp-2">{answer}</span>}
        >
          <Hint>{dayLabel(new Date(at))}</Hint>
        </Row>
      ))}
    </Group>
  );
}

function Origin({ origin }: Pick<Conversation, 'origin'>) {
  switch (origin) {
    case 'slack':
    case 'telegram':
    case 'discord':
      return <ServiceLogo name={origin} />;
    case 'email':
      return <Mail className="size-4.25" aria-label="Email" />;
    default:
      return <MessageCircle className="size-4.25" aria-hidden />;
  }
}
