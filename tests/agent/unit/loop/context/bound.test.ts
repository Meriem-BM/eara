import { BRIEF_CHARS, boundItems, cut, ITEM_CHARS } from '@agent/loop/context/bound.ts';
import { briefText } from '@agent/loop/messages.ts';
import type { CitableItem } from '@agent/tools/citable.ts';
import { describe, expect, it } from 'vitest';

const item = (id: string, length: number): CitableItem => ({
  type: 'live',
  id,
  text: `${id} `.padEnd(length, 'x'),
});

describe('bounding what a tool returns', () => {
  it('cuts a long item and keeps the order', () => {
    const { shown, omitted } = boundItems([item('a', 4_000), item('b', 10)], 12_000);
    expect(shown.map((i) => i.id)).toEqual(['a', 'b']);
    expect(shown[0]?.text).toHaveLength(ITEM_CHARS);
    expect(shown[0]?.text.endsWith('…')).toBe(true);
    expect(shown[1]?.text).toBe('b '.padEnd(10, 'x'));
    expect(omitted).toBe(0);
  });

  it('a cut never splits an emoji in two', () => {
    // The 🚀 sits across the cut: half of it alone would be a broken character.
    expect(cut('abc🚀def', 5)).toBe('abc…');
  });

  it('omits the items past the limit, never the first', () => {
    const many = ['a', 'b', 'c', 'd'].map((id) => item(id, 1_500));
    expect(boundItems(many, 3_200)).toMatchObject({ omitted: 2 });
    expect(boundItems(many, 3_200).shown.map((i) => i.id)).toEqual(['a', 'b']);
    expect(boundItems(many, 10).shown.map((i) => i.id)).toEqual(['a']);
  });

  it('a brief keeps refs and first words', () => {
    const long = item('a', 1_000);
    const brief = JSON.parse(briefText([{ ref: 'm1', receipt: long }], { status: 'ok' }));
    expect(brief).toEqual({
      items: [{ ref: 'm1', type: 'live', text: `${long.text.slice(0, BRIEF_CHARS - 1)}…` }],
      shortened: true,
      status: 'ok',
    });
  });
});
