/** Where someone with an account signs in to join a team, and back here after. */
export const signInPath = (code: string): string =>
  `/sign-in?${new URLSearchParams({ redirect_url: `/join/${code}` })}`;

/**
 * Where an emailed invitation takes someone who isn't signed in, and back here after. It
 * carries a ticket from Clerk that lets them in, and says if they already have an account.
 * Null for the team's shared link, which has no ticket.
 */
export function ticketPath(
  code: string,
  query: Record<string, string | string[] | undefined>,
): string | null {
  const { __clerk_ticket: ticket, __clerk_status: status } = query;
  if (typeof ticket !== 'string') return null;
  const params = new URLSearchParams({ redirect_url: `/join/${code}`, __clerk_ticket: ticket });
  return `${status === 'sign_in' ? '/sign-in' : '/sign-up'}?${params}`;
}
