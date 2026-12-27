/**
 * Where someone who isn't signed in goes to join a team, and back here after. An emailed
 * invitation carries a ticket from Clerk that lets them in, and says if they already have
 * an account.
 */
export function signUpPath(
  code: string,
  query: Record<string, string | string[] | undefined>,
): string {
  const { __clerk_ticket: ticket, __clerk_status: status } = query;
  const params = new URLSearchParams({ redirect_url: `/join/${code}` });
  if (typeof ticket === 'string') params.set('__clerk_ticket', ticket);
  return `${status === 'sign_in' ? '/sign-in' : '/sign-up'}?${params}`;
}
