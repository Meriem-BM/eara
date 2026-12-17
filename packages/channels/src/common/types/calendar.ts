export interface Invitation {
  uid: string;
  method: 'REQUEST' | 'CANCEL';
  title: string;
  /** Where to join: null when it has no Meet, Zoom or Teams link. */
  link: string | null;
  /** The organizer's address, lowercased. */
  organizer: string | null;
}

/** A stored invitation with an update applied. */
export interface MergedInvitation {
  ics: string;
  changed: boolean;
  /** False once the whole meeting is cancelled. */
  active: boolean;
}

export interface Occurrence {
  start: Date;
  end: Date;
  link: string | null;
  title: string;
}
