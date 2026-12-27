import { createClerkInvitations, teamInvitation } from '@channels/onboarding/invitations.ts';
import { expect, it } from 'vitest';

it('asks Clerk for a link that lets the address in, without an email from Clerk', async () => {
  const bodies: unknown[] = [];
  const clerk = createClerkInvitations({
    secretKey: 'sk_test',
    fetch: async (_, init) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json({ id: 'inv_1', url: 'https://clerk.test/accept' });
    },
  });
  expect(await clerk.linkFor('bo@acme.test', 'https://app.eara.test/join/abc')).toBe(
    'https://clerk.test/accept',
  );
  expect(bodies).toEqual([
    {
      email_address: 'bo@acme.test',
      redirect_url: 'https://app.eara.test/join/abc',
      notify: false,
      ignore_existing: true,
    },
  ]);
});

it("shows a company's name as text, never as HTML", () => {
  const { html, text } = teamInvitation({
    to: 'bo@acme.test',
    address: 'eara@eara.test',
    appUrl: 'https://app.eara.test',
    link: 'https://clerk.test/accept?a=1&b=2',
    inviter: 'Ada',
    company: '<img src=x> & Co',
    worksUntil: 'January 3',
    idempotencyKey: 'invite:1',
  });
  expect(html).toContain('&lt;img src=x&gt; &amp; Co');
  expect(html).not.toContain('<img src=x>');
  expect(html).toContain('href="https://clerk.test/accept?a=1&amp;b=2"');
  expect(text).toContain('Join the team: https://clerk.test/accept?a=1&b=2');
});
