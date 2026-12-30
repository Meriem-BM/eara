/** What it says that no model writes. */
export interface VoicePhrases {
  sorry: string;
  /** Said when the search is slow. Taken in turn, because one line every time sounds like a machine. */
  oneSec: readonly [string, ...string[]];
  /** Said while the work goes on. Taken in turn too. */
  handedOver: readonly [string, ...string[]];
  okay: string;
  dropped: string;
  /** Said to a "never mind" when it was already done, or may be. */
  tooLate: string;
  busy: string;
  /** Someone here is unknown, so nothing is handed over. */
  notHere: string;
  failed: string;
  /** After a yes, when nothing says whether it was done. */
  unsure: string;
  /** Work was dropped, because it was for the people who were here before. */
  listenersChanged: string;
  tooLong(topic: string): string;
  /** Said to new listeners once something was changed: it can't tell them what. */
  doneBefore(name: string): string;
  whoSaidThat(name: string): string;
  /** Added to a question that is only shown: people talk, so it can't tell what is for it. */
  howToAnswer(assistant: string): string;
}

export const DEFAULT_PHRASES: VoicePhrases = {
  sorry: "Sorry, I couldn't pull that up just now. Mind asking again?",
  oneSec: ['One sec, let me check.', 'Hmm, let me look.', 'Let me pull that up.'],
  handedOver: [
    "Let me check. Go on, I'll come back to you.",
    "I'll look into that and get back to you in a moment.",
    'On it. Carry on, this takes me a few seconds.',
  ],
  okay: 'Okay.',
  dropped: "Okay, I've stopped working on that.",
  tooLate: "It's too late to stop that one. I'll tell you how it went.",
  busy: "I'm still on the other things you asked. Give me a moment.",
  notHere: "I can't do that while there's someone here I don't know.",
  failed: "Sorry, that isn't working right now. Please ask me again later.",
  unsure: "I'm not sure that went through. Please check before you ask me again.",
  listenersChanged:
    'Someone new joined, so I dropped what I was working on. Ask me again if you still need it.',
  tooLong: (topic) => `I couldn't finish ${topic} in time. Shall I do it later?`,
  doneBefore: (name) => `${name}, I've finished with what you asked for before someone joined.`,
  whoSaidThat: (name) => `I heard more than one voice. ${name}, shall I go ahead?`,
  howToAnswer: (assistant) => `Start your answer with “${assistant}”, so I know it's for me.`,
};
