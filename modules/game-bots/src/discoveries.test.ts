import { describe, expect, it } from 'vitest';
import {
  discoveriesOf,
  discoveriesSchema,
  foundSince,
  initialDiscoveries,
  linkedDiscoverers,
  type RecipeDiscovery,
  withItemsFound,
  withRecipeFound,
} from '#src/discoveries.ts';

const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const found = (day: number, name: string | null, id: string | null = null) => ({
  at: at(day),
  by: id !== null ? { id } : name === null ? null : { username: name },
  chat: '-1001',
  message: String(day),
});
const crafted = (day: number, recipe: string | null, item: string): RecipeDiscovery => ({
  ...found(day, 'bob'),
  recipe,
  item,
  rarity: 'L1',
  story: null,
});

describe('who discovered what', () => {
  it('keeps each item’s earliest discovery, by its exact name, __proto__ too', () => {
    let d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'un sasso', via: 'drop' }],
      found(5, 'bob')
    );
    // Later: kept as it was, the same object.
    const same = withItemsFound(d, [{ item: 'un sasso', via: 'inventory' }], found(6, 'carol'));
    expect(same).toBe(d);
    // Earlier (told out of order): it wins.
    d = withItemsFound(d, [{ item: 'un sasso', via: 'craft' }], found(4, 'erin'));
    expect(d.items['un sasso']).toMatchObject({ via: 'craft', by: { username: 'erin' } });
    d = withItemsFound(
      d,
      [
        { item: '__proto__', via: 'drop' },
        { item: '', via: 'drop' },
      ],
      found(7, 'dave')
    );
    expect(Object.keys(d.items)).toEqual(['un sasso', '__proto__']);
    expect(discoveriesSchema.safeParse(JSON.parse(JSON.stringify(d))).success).toBe(true);
  });

  it('keeps each recipe by its name, else by the item it gave', () => {
    let d = withRecipeFound(initialDiscoveries(), crafted(5, 'La zuppa', 'il brodo'));
    d = withRecipeFound(d, crafted(6, null, 'la polvere'));
    expect(Object.keys(d.recipes)).toEqual(['La zuppa', 'la polvere']);
    expect(withRecipeFound(d, crafted(7, 'La zuppa', 'il brodo'))).toBe(d);
  });

  it('drops those before a new season’s start, and links a discoverer to their id', () => {
    let d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'un sasso', via: 'drop' }],
      found(5, 'Bob')
    );
    d = withItemsFound(d, [{ item: 'una pigna', via: 'drop' }], found(8, 'carol', '3000'));
    d = withRecipeFound(d, {
      ...crafted(9, 'La zuppa', 'il brodo'),
      by: { username: 'bob' },
    });
    expect(foundSince(d, null)).toBe(d);
    expect(foundSince(d, at(1))).toBe(d);
    expect(Object.keys(foundSince(d, at(6)).items)).toEqual(['una pigna']);
    expect(foundSince(d, at(6)).recipes).toBe(d.recipes);
    const linked = linkedDiscoverers(d, '2000', 'BOB');
    expect(linked.items['un sasso']?.by).toEqual({ id: '2000' });
    expect(linked.recipes['La zuppa']?.by).toEqual({ id: '2000' });
    expect(linked.items['una pigna']).toBe(d.items['una pigna']);
    expect(linkedDiscoverers(d, '9', 'nobody')).toBe(d);
  });

  it('reads them the earliest first, each discoverer by reference', () => {
    let d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'una pigna', via: 'drop' }],
      found(5, 'bob', '2000')
    );
    d = withItemsFound(d, [{ item: 'un sasso', via: 'drop' }], found(5, 'carol', '3000'));
    d = withRecipeFound(d, crafted(4, 'La zuppa', 'il brodo'));
    const read = discoveriesOf(d);
    // The same time: by name.
    expect(read.map((x) => [x.kind, x.name, x.by])).toEqual([
      ['recipe', 'La zuppa', { username: 'bob' }],
      ['item', 'un sasso', { id: '3000' }],
      ['item', 'una pigna', { id: '2000' }],
    ]);
    expect(discoveriesOf(d, { kind: 'recipe' })).toHaveLength(1);
    expect(discoveriesOf(d, { kind: 'item', since: at(5) })).toHaveLength(2);
    // By an id, or a username kept alone (in any case).
    expect(discoveriesOf(d, { player: '2000' })).toMatchObject([{ name: 'una pigna' }]);
    expect(discoveriesOf(d, { player: 'BOB' })).toMatchObject([{ name: 'La zuppa' }]);
    expect(discoveriesOf(d, { player: 'roberto' })).toEqual([]);
  });
});
