import { describe, expect, it } from 'vitest';
import { isSpecialRarity } from './rarity.ts';

describe('isSpecialRarity', () => {
  it('is false for a faction ladder’s step and a craft’s', () => {
    for (const r of ['B4', 'M12', 'N1', 'L2', 'B1', 'L10']) expect(isSpecialRarity(r)).toBe(false);
  });

  it('is true for any other rarity, none or empty included', () => {
    for (const r of ['X', 'R+', 'C', 'B', '', null, undefined, 'b1', 'B1+', 'X1', ' B1'])
      expect(isSpecialRarity(r)).toBe(true);
  });
});
