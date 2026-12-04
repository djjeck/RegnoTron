import { describe, expect, it } from 'vitest';
import {
  isId,
  isUsername,
  keyOfRef,
  type PlayerRef,
  playerRefSchema,
  refOfKey,
} from '#src/player-ref.ts';

// Invented players; the ids are made up.
describe('a player reference', () => {
  it('is an id alone, or a username alone', () => {
    expect(playerRefSchema.safeParse({ id: '2000' }).success).toBe(true);
    expect(playerRefSchema.safeParse({ username: 'bob' }).success).toBe(true);
  });

  it('refuses both, neither, an empty one, and anything else', () => {
    for (const bad of [
      { id: '2000', username: 'bob' },
      {},
      { id: '' },
      { username: '' },
      { name: 'bob' },
      { playerName: 'bob', playerId: '2000' },
      'bob',
      null,
    ])
      expect(playerRefSchema.safeParse(bad).success).toBe(false);
    // @ts-expect-error: the type refuses both, as the schema does.
    const both: PlayerRef = { id: '2000', username: 'bob' };
    expect(both).toBeDefined();
  });

  it('stands for a state key, and back: an id is digits, a username is not', () => {
    expect(isId('2000')).toBe(true);
    expect(isId('-1001')).toBe(true);
    expect(isId('bob')).toBe(false);
    expect(refOfKey('2000')).toEqual({ id: '2000' });
    expect(refOfKey('bob')).toEqual({ username: 'bob' });
    expect(keyOfRef({ id: '2000' })).toBe('2000');
    expect(keyOfRef({ username: 'bob' })).toBe('bob');
  });

  it('names a username in any case, never an id or none', () => {
    expect(isUsername({ username: 'Bob' }, 'BOB')).toBe(true);
    expect(isUsername({ username: 'bob' }, 'carol')).toBe(false);
    expect(isUsername({ id: '2000' }, '2000')).toBe(false);
    expect(isUsername(null, 'bob')).toBe(false);
  });
});
