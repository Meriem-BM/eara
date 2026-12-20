// What the asker is told when the run can't go on: that it stopped, how to pick it up,
// and how far it had got. Never what failed in detail, which may name a service's error.

export function escalationReply(found: number): string {
  const stopped =
    "I couldn't finish: something I rely on isn't answering right now. Say \"try again\" and I'll pick up where I left off.";
  if (found === 0) return stopped;
  return `${stopped} I had found ${found} ${found === 1 ? 'thing' : 'things'} so far.`;
}
