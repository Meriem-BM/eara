import { redactSensitive } from '@eara/memory';
import { describe, expect, it } from 'vitest';

// Secrets someone pastes are taken out, by kind; ordinary text is left as it is.

const redacted = (text: string) => redactSensitive(text).text;

// Made-up keys in two providers' lowercase shapes (OpenRouter: sk-or-v1- and 64 hex), built
// here so no key-shaped literal sits in the repo for a secret scanner to report.
const OPENROUTER_SHAPED = `sk-or-v1-${'0a1b2c3d'.repeat(8)}`;
const RESEND_SHAPED = `re_ab12cd34_${'ef56gh78'.repeat(3)}`;

describe('removing secrets from text', () => {
  it.each([
    [
      'key: -----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY----- done',
      'key: [removed: private_key] done',
    ],
    ['use sk-proj-abcdefghijklmnopqrstuvwx now', 'use [removed: api_key] now'],
    [`key ${OPENROUTER_SHAPED} ok`, 'key [removed: api_key] ok'],
    [`resend ${RESEND_SHAPED}`, 'resend [removed: api_key]'],
    ['token ghp_abcdefghijklmnopqrstuvwxyz0123', 'token [removed: api_key]'],
    ['slack xoxb-1234567890-abcdefghij', 'slack [removed: api_key]'],
    ['aws AKIAIOSFODNN7EXAMPLE.', 'aws [removed: api_key].'],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123def', 'jwt [removed: token]'],
    ['card 4111 1111 1111 1111.', 'card [removed: card].'],
    ['iban FR76 3000 6000 0112 3456 7890 189 THANKS', 'iban [removed: iban] THANKS'],
    ['password: hunter2', 'password: [removed: password]'],
    ['mdp = s3cret!', 'mdp = [removed: password]'],
    ['my password is hunter2', 'my password is [removed: password]'],
    ['le mot de passe est s3cret', 'le mot de passe est [removed: password]'],
    ['PIN: 4821', 'PIN: [removed: password]'],
  ])('removes each kind: %s', (input, output) => {
    expect(redacted(input)).toBe(output);
  });

  it('a card number must pass its checksum', () => {
    expect(redacted('4111 1111 1111 1111')).toBe('[removed: card]');
    expect(redacted('4111 1111 1111 1112')).toBe('4111 1111 1111 1112');
  });

  it('an IBAN must pass its checksum', () => {
    expect(redacted('FR76 3000 6000 0112 3456 7890 189')).toBe('[removed: iban]');
    expect(redacted('FR76 3000 6000 0112 3456 7890 188')).toBe('FR76 3000 6000 0112 3456 7890 188');
  });

  it.each([
    'Call me at +33 6 12 34 56 78',
    'Order 2026-12-20-0042',
    'id 3f2b8c1e-9d4a-4b7e-8f21-0c6d5e4a3b21',
    '€1,250,000',
    'reset your password tomorrow',
    'the pin is in the drawer',
    'sk-short',
    'We moved the launch to January 20.',
    'Notre SIRET : 732 829 320 00074',
    'SIRET 73282932000074',
    'IMEI 490154203237518',
    'My password is expired.',
    'the password is wrong!',
    'Pin: the launch post',
    'pwd: /home/sara/projects',
    'The re_index_all_documents_nightly job ran.',
    'Run re_engagement_campaign_for_q1_2026 next week.',
    'We use sk-learn-pipeline-for-the-new-model-xx.',
  ])('leaves ordinary text alone: %s', (text) => {
    expect(redactSensitive(text)).toEqual({ text, kinds: [] });
  });

  it('says what it removed, never what', () => {
    expect(redactSensitive('password: hunter2, card 4111 1111 1111 1111').kinds).toEqual([
      'password',
      'card',
    ]);
  });
});
