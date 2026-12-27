import { signToken, testAuth } from '@support/mocks/auth.ts';
import { expect, it } from 'vitest';

it("accepts a token from a provider whose clock is a moment ahead of the API's", async () => {
  const iat = Math.floor(Date.now() / 1000) + 2;
  const { verifyToken } = testAuth();
  expect(await verifyToken(await signToken('ada@acme.test', { iat }))).toEqual({
    email: 'ada@acme.test',
  });
});
