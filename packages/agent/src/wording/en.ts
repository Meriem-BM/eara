import type { PersonHere, SensitiveKind } from '@eara/core';

// What Eara says in fixed words, in English. Every other language has the same lines.

const secrets: Record<SensitiveKind, string> = {
  private_key: 'a private key',
  api_key: 'an API key',
  token: 'a token',
  card: 'a card number',
  iban: 'an IBAN',
  password: 'a password',
};

export const en = {
  /** How dates and lists are written. */
  locale: 'en-GB',

  reply: {
    introduction: (name: string, role: string, company: string) =>
      `I'm ${name}, an AI working as ${role} for ${company}. I remember what was decided and promised in the conversations you can see, and I show where each answer comes from. Ask me about a decision, a promise or a date.`,
    hello: (firstName: string) => `Hi ${firstName},`,
    nothingYet: "I don't have anything on that yet.",
    couldNotLook:
      "I couldn't look everywhere for that: something I rely on isn't answering right now. Ask me again in a few minutes.",
    ranOut: 'I ran out of time before I had a good answer. Ask me again, or one part at a time.',
    stopped:
      "I couldn't finish: something I rely on isn't answering right now. Say \"try again\" and I'll pick up where I left off.",
    foundSoFar: (found: number) =>
      `I had found ${found} ${found === 1 ? 'thing' : 'things'} so far.`,
  },

  approval: {
    ask: 'Shall I go ahead?',
    declined: "No problem, I'll leave it as it is.",
    done: 'Done.',
    expired: "That one waited too long, so I didn't do it. Just ask me again if you still want it.",
    unsure: "I'm not sure that went through. Have a look before asking me again.",
    failed: "That didn't work, so nothing was changed.",
    alreadyTried: "I already did that, or tried to, so I won't do it again.",
  },

  /** Added to a reply when it may not match what really happened. */
  changes: {
    done: '(The change you asked for was made.)',
    earlierDone: '(The change before this one was made.)',
    notDone: '(Nothing has been booked or changed.)',
    notAll: "(Not all of it was done: the last change didn't go through.)",
    unknown: '(That may or may not have gone through: check before trying again.)',
  },

  privacy: {
    privateOnly: "I can't share that here: ask me in a private chat.",
    secrets,
    leftOut: (what: string) => `(I left out what looked like ${what}; I don't keep those.)`,
  },

  memory: {
    correct: (content: string) => `Correct what I remember to: “${content}”`,
    forget: (text: string) => `I'll forget this for good: “${text}”`,
    forgetAll: (texts: readonly string[]) =>
      `I'll forget these for good:\n${texts.map((text) => `- “${text}”`).join('\n')}`,
    forgetConversation: (title: string | null, date: string | null) =>
      `I'll forget all of ${title === null ? 'that conversation' : `“${title}”`}${date === null ? '' : ` from ${date}`} for good, and what I learned from it.`,
    forgotten: 'Forgotten for good.',
    mergePeople: (duplicate: string, real: string, realIsMember: boolean) =>
      `I'll treat ${duplicate} and ${real} as one person: ${real}. ${realIsMember ? `They will see everything ${duplicate} was part of, private meetings included.` : `If they join one day, they will see everything ${duplicate} was part of, private meetings included.`} Be sure it's the same person. You can undo it by telling me they're not the same.`,
    mergeTopics: (duplicate: string, real: string) =>
      `I'll treat “${duplicate}” and “${real}” as the same thing. Nobody sees more than they do now. You can undo it by telling me they're not the same.`,
    merged: (duplicate: string, real: string) => `${duplicate} and ${real} are now one.`,
    splitPeople: (duplicate: string, real: string) =>
      `I'll treat ${duplicate} and ${real} as two people again. ${real} no longer sees what only ${duplicate} was part of. What I learned while they were one stays with ${real}.`,
    splitTopics: (duplicate: string, real: string) =>
      `I'll treat “${duplicate}” and “${real}” as two separate things again.`,
    separated: (duplicate: string, real: string) => `${duplicate} and ${real} are separate again.`,
  },

  booking: {
    meeting: ({ title, day, from, to, timezone, people }: MeetingWords) =>
      `"${title}" on ${day}, ${from}–${to} (${timezone}), with ${people.length === 0 ? 'no one else' : people.join(', ')}`,
    propose: (meeting: string, hasGuests: boolean) =>
      `Book ${meeting}, on your Google Calendar.${hasGuests ? ' They get an invitation.' : ''}`,
    booked: (meeting: string) => `Booked ${meeting}.`,
    notSetUp: "Calendars aren't set up.",
    connect: 'Connect your Google Calendar first, from the Integrations page.',
    reconnect: 'Reconnect your calendar so I can add events to it.',
    unknownPerson: (name: string) =>
      `Who is ${name}? I can only invite members of the team, by name.`,
    whichPerson: (name: string) =>
      `Which ${name}? More than one member has that name: give their full name.`,
    invalidTime: 'That date or time is not valid.',
    timePassed: 'That time has passed.',
    notAsAsked: 'Something was added, but not as asked: check your calendar.',
  },

  meetings: {
    join: (link: string) => `Join ${link} now.`,
    onMyWay: "I'm on my way. Please let me in when I ask to join.",
    sendLink: "Send me the meeting's link and I'll join.",
    noTimeLeft:
      "Your company has used all its meeting time for today, so I can't join. Ask me again after midnight UTC.",
    untitled: 'your meeting',
  },

  teammates: {
    propose: (name: string, text: string) => `I'll send ${name} this: “${text}”`,
    sent: (name: string) => `It's on its way to ${name}.`,
    unknown: (name: string) => `I can only write to people on the team, and I can't find ${name}.`,
    which: (name: string) => `More than one person is called ${name}. Which one, by full name?`,
  },

  whoIsHere: {
    question: (title: string) => `Who is in “${title}”?`,
    ask: ({ title, people }: PeopleHereWords) => {
      const names = people.map(
        ({ name, isInviter, isTwice }) =>
          `${isInviter ? 'you' : name}${isTwice ? ' (there twice)' : ''}`,
      );
      const isIt = !people.some(({ isInviter }) => isInviter)
        ? 'Is that really them?'
        : people.length === 1
          ? 'Is that really you?'
          : 'Is that right?';
      const list = new Intl.ListFormat('en-GB').format(names);
      return `I see ${list} in “${title}”. ${isIt}\n\nAnyone can type a name, so I only use what is said in the call until you say yes.`;
    },
    confirmed: (title: string) =>
      `Thanks. I can use what I remember in “${title}” now, as far as everyone there may see it.`,
  },

  followUp: {
    subject: (to: string) => `Your follow-up to ${to}`,
    asked: (to: string, call: string) => `Draft the follow-up to ${to} after ${call}`,
    draft: (to: string, call: string, draft: { text: string; missing: string | null }) =>
      `Here's a follow-up to ${to} after ${call}. Send it yourself if it sounds right:\n\n${draft.text}${draft.missing === null ? '' : `\n\nBefore you send it: ${draft.missing}`}`,
    none: (to: string, call: string, why: string | null) =>
      `I wouldn't send ${to} a follow-up after ${call}. ${why ?? 'I found nothing in it that needs one.'}`,
    unsure: (to: string, call: string, missing: string | null) =>
      `I tried a follow-up to ${to} after ${call}, but I didn't get one I'd send. ${missing ?? "Tell me what you want it to say and I'll try again."}`,
    changeHere: 'Want it different? Just tell me, like "shorter" or "leave out the price".',
    changeInChat: 'Want it different? Tell me in a chat, like "shorter" or "leave out the price".',
    noCall: (who: string | null) =>
      `I can't find a recent call ${who === null ? 'with someone from outside' : `with ${who}`} that you were in, so I have nothing to follow up on.`,
  },

  notes: {
    note: (request: string) => `Note for after the meeting: “${request}”`,
    willDo: (request: string) =>
      `Noted for after the meeting, when I'll start on it in your private chat: “${request}”`,
    willRemind: (request: string) =>
      `Noted, though I can't do it myself. I'll send it to you after the meeting: “${request}”`,
    drop: (request: string) => `Drop the note: “${request}”`,
    dropped: (request: string) => `Dropped the note: “${request}”`,
    missing: "I don't have that noted.",
  },

  github: {
    createIssue: ({ repo, title, body, isPublic }: IssueWords) =>
      `Open this issue in ${repo}, in your name:\n\n“${title}”\n\n${body}${isPublic ? '\n\nThat repository is public: anyone can read it.' : ''}`,
    comment: ({ where, title, body, isPublic }: CommentWords) =>
      `Comment on ${where} (“${title}”), in your name:\n\n${body}${isPublic ? '\n\nThat repository is public: anyone can read it.' : ''}`,
    closeIssue: (where: string, title: string, reason: 'completed' | 'not_planned') =>
      `Close ${where} (“${title}”) as ${reason === 'completed' ? 'completed' : 'not planned'}.`,
    created: (title: string, url: string) => `Opened the issue “${title}”: ${url}`,
    commented: (url: string) => `Added the comment: ${url}`,
    closed: (url: string) => `Closed the issue: ${url}`,
    connect: 'Connect your GitHub first, from the Integrations page.',
    missing: "I can't find that on GitHub, or you can't see it with the repositories you chose.",
    notAnIssue: 'That is a pull request, and I only close issues.',
    alreadyClosed: 'That issue is closed already.',
    refused:
      "GitHub said no, so nothing was changed. You or Eara's GitHub App may not be allowed to change issues there.",
  },

  data: {
    periods: { 90: '90 days', 365: '1 year' },
    keptForGood: 'Conversations and answers are kept for good.',
    keptFor: (period: string) =>
      `Conversations and answers are kept for ${period}, then erased. What was learned from them stays.`,
    keepForGood:
      "I'll keep conversations and my answers for good from now on. What was erased already can't come back.",
    keepFor: (period: string) =>
      `I'll keep conversations and my answers for ${period}, for everyone. Anything older is erased for good within the hour, and the rest as it gets that old. What I learned from them stays, without the quotes.`,
    sendMine: 'Email you a file of your own data, to your sign-in address.',
    onItsWay: 'Your data is on its way to your sign-in address.',
    sentAlready: 'You asked for it already within the hour: that email is the one to look for.',
    remove: (name: string, email: string) =>
      `I'll remove ${name} (${email}). They lose access right away, and I email them what is theirs. What only they could see is erased 30 days after that email; what the team shares stays, and groups they linked carry on in your name. The current invite link stops working, so nobody can use it to come back in.`,
    removed: (name: string) => `${name} no longer has access.`,
  },
};

/** The lines every language must have. */
export type Wording = typeof en;

export interface PeopleHereWords {
  title: string;
  people: readonly PersonHere[];
}

export interface IssueWords {
  repo: string;
  title: string;
  body: string;
  isPublic: boolean;
}

export interface CommentWords {
  /** For example: acme/shop#12 */
  where: string;
  title: string;
  body: string;
  isPublic: boolean;
}

export interface MeetingWords {
  title: string;
  day: string;
  from: string;
  to: string;
  timezone: string;
  people: readonly string[];
}
