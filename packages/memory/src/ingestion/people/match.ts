import type { Handle, IdentityKind, Person } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import { nameKey, type Participant } from './collect.ts';

// Confidence of identities learned from a source, not confirmed by the person.
const HANDLE_CONFIDENCE = 0.8;
const MEETING_NAME_CONFIDENCE = 0.5;

const canonicalId = (person: Person): string => person.mergedInto ?? person.id;
const handleKey = (handle: Handle): string => `${handle.kind}:${handle.value}`;

/**
 * A handle first (email, Telegram id), then, for meetings only, a name this person
 * was seen under before, then the exact display name. A display name shared by two
 * people is NOT guessed: mapping a speaker to the wrong person would show them the
 * wrong conversations, so a new contact is created instead. Returns participant
 * name key → person id.
 */
export async function resolveParticipants(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  participants: readonly Participant[],
): Promise<Map<string, string>> {
  const byHandle = new Map<string, string>();
  const handlesByKind = new Map<IdentityKind, string[]>();
  for (const handle of participants.flatMap((participant) => participant.handles)) {
    handlesByKind.set(handle.kind, [...(handlesByKind.get(handle.kind) ?? []), handle.value]);
  }
  for (const [kind, values] of handlesByKind) {
    for (const match of await tx.findPeopleByIdentity(kind, values)) {
      byHandle.set(handleKey({ kind, value: match.value }), canonicalId(match.person));
    }
  }

  const named = participants.filter((participant) => participant.matchByName);
  const byMeetingName = new Map(
    (
      await tx.findPeopleByIdentity(
        'meeting_name',
        named.map((participant) => nameKey(participant.name)),
      )
    ).map((match) => [match.value, canonicalId(match.person)]),
  );
  const byDisplayName = new Map<string, Set<string>>();
  for (const match of await tx.findPeopleByDisplayName(named.map((p) => p.name))) {
    const key = nameKey(match.value);
    byDisplayName.set(key, (byDisplayName.get(key) ?? new Set()).add(canonicalId(match.person)));
  }

  const resolved = new Map<string, string>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const byName = byDisplayName.get(key);
    const known =
      participant.handles.map((handle) => byHandle.get(handleKey(handle))).find(isDefined) ??
      (participant.matchByName
        ? (byMeetingName.get(key) ?? (byName?.size === 1 ? [...byName][0] : undefined))
        : undefined);
    if (known !== undefined) {
      resolved.set(key, known);
      continue;
    }
    const contact = await tx.createContact({
      id: deps.ids.uuid(),
      displayName: participant.name,
      identities: [
        ...participant.handles.map((handle) => ({ ...handle, confidence: HANDLE_CONFIDENCE })),
        ...(participant.matchByName
          ? [{ kind: 'meeting_name' as const, value: key, confidence: MEETING_NAME_CONFIDENCE }]
          : []),
      ],
      createdAt: deps.clock.now(),
    });
    // Two participant names with one handle: the second reuses this contact.
    for (const handle of participant.handles) byHandle.set(handleKey(handle), contact.id);
    resolved.set(key, contact.id);
  }
  return resolved;
}

const isDefined = <T>(value: T | undefined): value is T => value !== undefined;
