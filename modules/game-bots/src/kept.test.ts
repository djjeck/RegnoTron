import { describe, expect, it } from 'vitest';
import { KEPT_MAX, keptByState } from './kept.ts';

/** A query that counts the times it is worked out: a player's items, summed. */
function counted() {
  const calls = { n: 0 };
  const run = (s: { items: Record<string, number> }, input: { player?: string | undefined }) => {
    calls.n += 1;
    return {
      player: input.player ?? 'owner',
      total: Object.values(s.items).reduce((a, b) => a + b),
    };
  };
  return { calls, run };
}

describe('keptByState', () => {
  it('answers as the query does, working it out once per state and input', () => {
    const { calls, run } = counted();
    const kept = keptByState(run);
    const s = { items: { sasso: 2, ramo: 3 } };
    expect(kept(s, {})).toEqual(run(s, {}));
    calls.n = 0;
    const first = kept(s, { player: 'alice' });
    expect(kept(s, { player: 'alice' })).toBe(first);
    expect(calls.n).toBe(1);
    // A field left undefined is one not given.
    expect(kept(s, { player: undefined })).toEqual({ player: 'owner', total: 5 });
    expect(kept(s, {})).toEqual({ player: 'owner', total: 5 });
    expect(calls.n).toBe(1);
    // Another input is another answer.
    expect(kept(s, { player: 'bob' })).toEqual({ player: 'bob', total: 5 });
    expect(calls.n).toBe(2);
  });

  it('works it out again for a new state, a change being a new object', () => {
    const { calls, run } = counted();
    const kept = keptByState(run);
    const s = { items: { sasso: 2 } };
    expect(kept(s, {}).total).toBe(2);
    const next = { ...s, items: { ...s.items, ramo: 1 } };
    expect(kept(next, {}).total).toBe(3);
    expect(calls.n).toBe(2);
    // The state before keeps its own, until it is let go.
    expect(kept(s, {}).total).toBe(2);
    expect(calls.n).toBe(2);
  });

  it('keeps no more than its most answers for one state', () => {
    const { calls, run } = counted();
    const kept = keptByState(run, 2);
    const s = { items: { sasso: 1 } };
    kept(s, { player: 'a' });
    kept(s, { player: 'b' });
    kept(s, { player: 'c' });
    expect(calls.n).toBe(3);
    // Those kept were dropped to keep `c`.
    kept(s, { player: 'c' });
    kept(s, { player: 'a' });
    expect(calls.n).toBe(4);
    expect(KEPT_MAX).toBeGreaterThan(100);
  });
});
