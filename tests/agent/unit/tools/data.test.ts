import { en } from '@agent/wording/en.ts';
import { type ActionTool, TOOLS, type ToolContext, toolsetFor } from '@eara/agent';
import type { KeepDays, Person, PrivacyControls } from '@eara/core';
import { describe, expect, it, vi } from 'vitest';

// Who may manage the company's data in a chat, and the exact words they say yes to.

const members = [
  { personId: 'p-ada', name: 'Ada Owner', email: 'ada@acme.test' },
  { personId: 'p-omar1', name: 'Omar Said', email: 'omar@acme.test' },
  { personId: 'p-omar2', name: 'Omar Haddad', email: 'omar.h@acme.test' },
];

function context(role: Person['role'], { keeps = null as KeepDays, canEmail = true } = {}) {
  const removeMember = vi.fn<PrivacyControls['removeMember']>(async () => {});
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p-ada' },
    asker: { id: 'p-ada', role },
    now: new Date('2026-12-23T10:00:00Z'),
    askedIn: { channel: 'telegram', ref: 'ada-chat' },
    wording: en,
    data: {
      privacy: { keepDays: async () => keeps, removeMember },
      team: { memberAddresses: async () => members },
      canEmail,
    },
  } as unknown as ToolContext;
  return { ctx, removeMember };
}

const tool = (name: string): ActionTool => {
  const found = TOOLS.find((each) => each.name === name);
  if (found?.effect !== 'action') throw new Error(`no action ${name}`);
  return found;
};
const refusal = async (action: ActionTool, ctx: ToolContext, input: unknown) => {
  const checked = await action.check(ctx, input);
  return checked.ok ? null : checked.error.message;
};
const removal = tool('remove_member');
const keeping = tool('set_how_long_to_keep');

describe('managing data in a chat', () => {
  it('is offered only in a private chat that can manage it', () => {
    const offered = (isPrivate: boolean, managesData: boolean) =>
      toolsetFor('chat', {
        allowNoReply: false,
        private: isPrivate,
        has: managesData ? ['data'] : [],
      }).some((each) => each.name === 'remove_member');
    expect([offered(true, true), offered(false, true), offered(true, false)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("refuses a member what is the owner's to decide", async () => {
    const { ctx } = context('member');
    expect(await refusal(removal, ctx, { name: 'Omar Said' })).toContain('Only the owner');
    expect(await refusal(keeping, ctx, { period: '90 days' })).toContain('Only the owner');
  });

  it('removes nobody it is not sure of', async () => {
    const { ctx } = context('owner');
    expect(await refusal(removal, ctx, { name: 'Omar' })).toContain('Which Omar?');
    expect(await refusal(removal, ctx, { name: 'Lina' })).toContain('Nobody');
    expect(await refusal(removal, ctx, { name: 'Ada' })).toContain("can't remove themselves");
    const noEmail = context('owner', { canEmail: false }).ctx;
    expect(await refusal(removal, noEmail, { name: 'Omar Said' })).toContain('Email');
  });

  it('asks first, naming who goes, then removes exactly them', async () => {
    const { ctx, removeMember } = context('owner');
    expect(removal.approval).toBe('ask');
    const checked = await removal.check(ctx, { name: 'omar said' });
    if (!checked.ok) throw new Error(checked.error.message);
    expect(checked.description).toContain('Omar Said (omar@acme.test)');

    // Someone else goes by that name by the time they say yes.
    const since = [{ personId: 'p-omar3', name: 'Omar Said', email: 'omar.new@acme.test' }];
    const later = {
      ...ctx,
      data: { ...ctx.data, team: { memberAddresses: async () => since } },
    } as ToolContext;
    expect(await removal.call(later, checked.change, 'key')).toMatchObject({ ok: true });
    expect(removeMember.mock.calls).toEqual([[ctx.scope, 'p-omar1', ctx.now, ctx.askedIn]]);
  });

  it('removes by address too', async () => {
    const { ctx } = context('owner');
    expect(await removal.check(ctx, { name: 'omar.h@acme.test' })).toMatchObject({
      ok: true,
      change: { personId: 'p-omar2' },
    });
  });

  it('says when things are kept that long already', async () => {
    const { ctx } = context('owner', { keeps: 90 });
    expect(await refusal(keeping, ctx, { period: '90 days' })).toContain('already');
    expect(await keeping.check(ctx, { period: 'forever' })).toMatchObject({ ok: true });
  });
});
