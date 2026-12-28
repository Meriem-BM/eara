import { redactSecrets } from '@eara/guard';
import { describe, expect, it } from 'vitest';

// Secrets someone pastes are taken out, by kind; ordinary text is left as it is.

const redacted = (text: string) => redactSecrets(text).text;

// Made-up keys in two providers' lowercase shapes (OpenRouter: sk-or-v1- and 64 hex), built
// here so no key-shaped literal sits in the repo for a secret scanner to report.
const OPENROUTER_SHAPED = `sk-or-v1-${'0a1b2c3d'.repeat(8)}`;
const RESEND_SHAPED = `re_ab12cd34_${'ef56gh78'.repeat(3)}`;
const ANTHROPIC_SHAPED = `sk-ant-api03-abc123-${'XyZ9QwErTy'.repeat(3)}`;
const UUID_SHAPED = `sk-${['1b2c3d4e', '5f6a', '7b8c', '9d0e', '1f2a3b4c5d6e'].join('-')}`;
const PROJECT_SHAPED = `sk-proj-ab-cd-${'EFGHIJKL'.repeat(3)}`;
const DASHED_SHAPED = `sk-or-v1-${'abcdef'.repeat(2)}-0123456789ab`;
const AWS_TEMPORARY = `ASIA${'IOSFODNN'.repeat(2)}`;
const GITHUB_REFRESH = `ghr_${'aB1c'.repeat(9)}`;
const SLACK_APP = `xapp-1-A012345-${'ab12'.repeat(8)}`;
// A provider no list knows: found by the word before it and its randomness.
const UNKNOWN_PROVIDER = `zz_live_${'8fK2qPz9X1mN'.repeat(2)}`;

describe('removing secrets from text', () => {
  it.each([
    [
      'key: -----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY----- done',
      'key: [removed: private_key] done',
    ],
    ['use sk-proj-abcdefghijklmnopqrstuvwx now', 'use [removed: api_key] now'],
    [`key ${OPENROUTER_SHAPED} ok`, 'key [removed: api_key] ok'],
    [`resend ${RESEND_SHAPED}`, 'resend [removed: api_key]'],
    [`key ${ANTHROPIC_SHAPED}.`, 'key [removed: api_key].'],
    [`key ${UUID_SHAPED}`, 'key [removed: api_key]'],
    [`key ${PROJECT_SHAPED}`, 'key [removed: api_key]'],
    [`key ${DASHED_SHAPED}`, 'key [removed: api_key]'],
    ['token ghp_abcdefghijklmnopqrstuvwxyz0123', 'token [removed: api_key]'],
    ['slack xoxb-1234567890-abcdefghij', 'slack [removed: api_key]'],
    ['aws AKIAIOSFODNN7EXAMPLE.', 'aws [removed: api_key].'],
    [`aws ${AWS_TEMPORARY}`, 'aws [removed: api_key]'],
    [`refresh ${GITHUB_REFRESH}`, 'refresh [removed: api_key]'],
    [`app ${SLACK_APP}`, 'app [removed: api_key]'],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123def', 'jwt [removed: token]'],
    ['card 4111 1111 1111 1111.', 'card [removed: card].'],
    ['iban FR76 3000 6000 0112 3456 7890 189 THANKS', 'iban [removed: iban] THANKS'],
    ['password: hunter2', 'password: [removed: password]'],
    ['mdp = s3cret!', 'mdp = [removed: password]'],
    ['my password is hunter2', 'my password is [removed: password]'],
    ['le mot de passe est s3cret', 'le mot de passe est [removed: password]'],
    ['PIN: 4821', 'PIN: [removed: password]'],
    ['PIN: 4821.', 'PIN: [removed: password].'],
    ['(pin: 4821)', '(pin: [removed: password])'],
    ['*Password:* hunter2', '*Password:* [removed: password]'],
    ['**Password**: hunter2', '**Password**: [removed: password]'],
    ['**PIN:** 4821', '**PIN:** [removed: password]'],
    [`**Token:** ${UNKNOWN_PROVIDER}`, '**Token:** [removed: api_key]'],
    [
      'db postgres://admin:s3cretPw!@db.internal:5432/app',
      'db postgres://admin:[removed: password]@db.internal:5432/app',
    ],
    ['https://bob:hunter2@example.com', 'https://bob:[removed: password]@example.com'],
    ['redis://:hunter2@cache:6379', 'redis://:[removed: password]@cache:6379'],
    ['card 4111.1111.1111.1111', 'card [removed: card]'],
    ['exp 12.26.4111 1111 1111 1111', 'exp 12.26.[removed: card]'],
    ['cvv 123.4111111111111111', 'cvv 123.[removed: card]'],
    ['4111 1111 1111 1111 12/26', '[removed: card] 12/26'],
    ['postgres://user:p@ss@db.host', 'postgres://user:[removed: password]@db.host'],
    ['postgres://user:p/ss@db', 'postgres://user:[removed: password]@db'],
    ['https://bob:hunter2@example.com/@sara', 'https://bob:[removed: password]@example.com/@sara'],
    [`token: ${UNKNOWN_PROVIDER}`, 'token: [removed: api_key]'],
    [`API-Schlüssel = ${UNKNOWN_PROVIDER}`, 'API-Schlüssel = [removed: api_key]'],
    [`clé secrète : ${UNKNOWN_PROVIDER}.`, 'clé secrète : [removed: api_key].'],
    ['パスワード: x9Kq2mP7', 'パスワード: [removed: password]'],
    ['密码：abc12345', '密码：[removed: password]'],
    ['Passwort: Sommer2026!', 'Passwort: [removed: password]'],
    ['contraseña = gato123', 'contraseña = [removed: password]'],
    ['пароль: qwerty12', 'пароль: [removed: password]'],
    ['كلمة المرور: zx81kq', 'كلمة المرور: [removed: password]'],
    [`{"api_key": "${UNKNOWN_PROVIDER}"}`, '{"api_key": "[removed: api_key]"}'],
    [`export OPENAI_API_KEY=${UNKNOWN_PROVIDER}`, 'export OPENAI_API_KEY=[removed: api_key]'],
    [`GITHUB_TOKEN=${UNKNOWN_PROVIDER}`, 'GITHUB_TOKEN=[removed: api_key]'],
    [`Authorization: Bearer ${UNKNOWN_PROVIDER}`, 'Authorization: Bearer [removed: api_key]'],
    [`the api key is ${UNKNOWN_PROVIDER}.`, 'the api key is [removed: api_key].'],
    [`token = '${UNKNOWN_PROVIDER}'`, "token = '[removed: api_key]'"],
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
    'commit 9fceb02d0ae598e95dc970b74767f19372d61af8 merged',
    'see https://app.example.com/runs/3f2b8c1e-9d4a-4b7e-8f21-0c6d5e4a3b21',
    'https://example.com:8080/@sara/notes',
    'https://sara@example.com/path',
    'http://localhost:3000?u=bob@x.com',
    'between 41.111111 and 1111.111111',
    'at 45.000000 12.345678',
    'token: the blue one',
    'Token: Donaudampfschifffahrtsgesellschaft',
    'secret: launch-plan-for-next-quarter',
    'Le token : celui de Léa',
    'das Passwort ist geändert',
    'la contraseña es válida',
    'пароль это новый',
    'hasło jest błędne',
    'le mot de passe est périmé',
    'The re_index_v2_documents_2026 job ran.',
    'Run re_run_2026_11_30_nightly_batch again.',
    'the token is valid until Friday',
  ])('leaves ordinary text alone: %s', (text) => {
    expect(redactSecrets(text)).toEqual({ text, kinds: [] });
  });

  it('says what it removed, never what', () => {
    expect(redactSecrets('password: hunter2, card 4111 1111 1111 1111').kinds).toEqual([
      'password',
      'card',
    ]);
  });
});

it('stays fast on a long run of punctuation', () => {
  const started = performance.now();
  redactSecrets(`token: ${'!'.repeat(100_000)}a`);
  expect(performance.now() - started).toBeLessThan(500);
});
