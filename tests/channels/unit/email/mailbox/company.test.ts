import { chooseCompany } from '@channels/email/mailbox/company.ts';
import { describe, expect, it } from 'vitest';

const acme = { workspaceId: 'w-acme', name: 'Acme', known: false };
const beta = { workspaceId: 'w-beta', name: 'Beta Labs', known: false };

describe('chooseCompany', () => {
  it('takes the only company', () => {
    expect(chooseCompany([acme], null)).toBe('w-acme');
  });

  it('takes the one that already has the thread', () => {
    expect(chooseCompany([acme, { ...beta, known: true }], 'Re: Launch')).toBe('w-beta');
  });

  it('takes the one named in brackets in the subject, whatever its case', () => {
    expect(chooseCompany([acme, beta], '[beta labs] Launch')).toBe('w-beta');
  });

  it('does not guess', () => {
    expect(chooseCompany([acme, beta], 'Launch')).toBeNull();
    expect(chooseCompany([acme, beta], '[Acme][Beta Labs] Launch')).toBeNull();
    expect(
      chooseCompany(
        [
          { ...acme, known: true },
          { ...beta, known: true },
        ],
        null,
      ),
    ).toBeNull();
  });
});
