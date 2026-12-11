import type { Person } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import { nameKey, type Participant } from './collect.ts';

// Confidence of identities learned from a transcript, not confirmed by the person.
const EMAIL_CONFIDENCE = 0.8;
const MEETING_NAME_CONFIDENCE = 0.5;

const canonicalId = (person: Person): string => person.mergedInto ?? person.id;

/**
 * Email first, then a name this person was seen under before, then
 * the exact display name. A display name shared by two people is NOT guessed:
 * mapping a speaker to the wrong person would show them the wrong meetings, so
 * a new contact is created instead. Returns participant name key → person id.
 */
export async function resolveParticipants(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  participants: readonly Participant[],
): Promise<Map<string, string>> {
  const emails = participants.flatMap((participant) =>
    participant.email === null ? [] : [participant.email],
  );
  const keys = participants.map((participant) => nameKey(participant.name));
  const byEmail = new Map(
    (await tx.findPeopleByIdentity('email', emails)).map((match) => [
      match.value,
      canonicalId(match.person),
    ]),
  );
  const byMeetingName = new Map(
    (await tx.findPeopleByIdentity('meeting_name', keys)).map((match) => [
      match.value,
      canonicalId(match.person),
    ]),
  );
  const byDisplayName = new Map<string, Set<string>>();
  for (const match of await tx.findPeopleByDisplayName(
    participants.map((participant) => participant.name),
  )) {
    const key = nameKey(match.value);
    byDisplayName.set(key, (byDisplayName.get(key) ?? new Set()).add(canonicalId(match.person)));
  }

  const resolved = new Map<string, string>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const byName = byDisplayName.get(key);
    const known =
      (participant.email === null ? undefined : byEmail.get(participant.email)) ??
      byMeetingName.get(key) ??
      (byName?.size === 1 ? [...byName][0] : undefined);
    if (known !== undefined) {
      resolved.set(key, known);
      continue;
    }
    const contact = await tx.createContact({
      id: deps.ids.uuid(),
      displayName: participant.name,
      identities: [
        ...(participant.email === null
          ? []
          : [{ kind: 'email' as const, value: participant.email, confidence: EMAIL_CONFIDENCE }]),
        { kind: 'meeting_name', value: key, confidence: MEETING_NAME_CONFIDENCE },
      ],
      createdAt: deps.clock.now(),
    });
    // Two participant names with one email: the second reuses this contact.
    if (participant.email !== null) byEmail.set(participant.email, contact.id);
    resolved.set(key, contact.id);
  }
  return resolved;
}
