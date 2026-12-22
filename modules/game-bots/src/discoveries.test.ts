import { describe, expect, it } from 'vitest';
import {
  type Discoveries,
  discoveriesOf,
  discoveriesSchema,
  foundSince,
  initialDiscoveries,
  isGroupChat,
  type ItemDiscovery,
  linkedDiscoverers,
  type RecipeDiscovery,
  withGroupsKnown,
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
    // Named nothing: not kept.
    expect(withRecipeFound(d, crafted(8, null, ''))).toBe(d);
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

describe("an item's first ownership in a group chat", () => {
  const inChat = (day: number, name: string, chat: string | null) => ({
    ...found(day, name),
    chat,
    place: null,
  });

  it('tells a group chat: a Telegram one by a negative id, an IRC channel', () => {
    for (const chat of ['-1001', '-42', '#lobby']) expect(isGroupChat(chat)).toBe(true);
    for (const chat of ['@LoreGameBot', '1000', '', '-', '-12a', 'lobby', null])
      expect(isGroupChat(chat)).toBe(false);
  });

  it('is the discovery itself when it happened in a group', () => {
    const d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'un sasso', via: 'drop' }],
      inChat(5, 'bob', '#lobby')
    );
    const { group, ...discovery } = d.items['un sasso'] as ItemDiscovery;
    expect(group).toEqual(discovery);
    expect(discovery).toMatchObject({ chat: '#lobby', via: 'drop' });
    // A later one, in a group too, moves nothing.
    expect(
      withItemsFound(d, [{ item: 'un sasso', via: 'gift' }], inChat(6, 'carol', '-1001'))
    ).toBe(d);
  });

  it('is none for one in a private chat, set by its first ownership in a group, moved by no later one', () => {
    let d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'una conchiglia', via: 'drop' }],
      inChat(5, 'alice', '@LoreGameBot')
    );
    expect(d.items['una conchiglia']?.group).toBeNull();
    // Another private one, or one told nowhere: still none, the same discoveries.
    for (const chat of ['@LoreGameBot', null])
      expect(
        withItemsFound(d, [{ item: 'una conchiglia', via: 'inventory' }], inChat(6, 'bob', chat))
      ).toBe(d);
    d = withItemsFound(
      d,
      [{ item: 'una conchiglia', via: 'purchase' }],
      inChat(7, 'carol', '-1001')
    );
    expect(d.items['una conchiglia']).toMatchObject({
      at: at(5),
      via: 'drop',
      chat: '@LoreGameBot',
      group: { at: at(7), by: { username: 'carol' }, via: 'purchase', chat: '-1001', message: '7' },
    });
    // A later one in a group: nothing moves.
    expect(
      withItemsFound(d, [{ item: 'una conchiglia', via: 'drop' }], inChat(8, 'dave', '-1001'))
    ).toBe(d);
    // An earlier one in a group, told out of order: it wins.
    d = withItemsFound(d, [{ item: 'una conchiglia', via: 'craft' }], inChat(6, 'erin', '#lobby'));
    expect(d.items['una conchiglia']).toMatchObject({
      at: at(5),
      group: { at: at(6), by: { username: 'erin' }, via: 'craft' },
    });
    // An earlier discovery, private, told out of order: the discovery moves, its group stays.
    d = withItemsFound(d, [{ item: 'una conchiglia', via: 'gift' }], inChat(4, 'frank', null));
    expect(d.items['una conchiglia']).toMatchObject({
      at: at(4),
      via: 'gift',
      chat: null,
      group: { at: at(6), by: { username: 'erin' } },
    });
    expect(discoveriesSchema.safeParse(JSON.parse(JSON.stringify(d))).success).toBe(true);
    // Read with the discovery.
    expect(discoveriesOf(d)).toMatchObject([
      { kind: 'item', name: 'una conchiglia', group: { at: at(6) } },
    ]);
  });

  it('links its owner to their id, as the discoverer', () => {
    let d = withItemsFound(
      initialDiscoveries(),
      [{ item: 'una conchiglia', via: 'drop' }],
      inChat(5, 'alice', '@LoreGameBot')
    );
    d = withItemsFound(d, [{ item: 'una conchiglia', via: 'drop' }], inChat(6, 'Bob', '-1001'));
    d = withItemsFound(d, [{ item: 'un sasso', via: 'drop' }], inChat(7, 'bob', '-1001'));
    const linked = linkedDiscoverers(d, '2000', 'BOB');
    expect(linked.items['una conchiglia']).toMatchObject({
      by: { username: 'alice' },
      group: { by: { id: '2000' } },
    });
    expect(linked.items['un sasso']).toMatchObject({
      by: { id: '2000' },
      group: { by: { id: '2000' } },
    });
    // Linking alice's: hers alone, the group ownership another's.
    const hers = linkedDiscoverers(d, '1000', 'alice');
    expect(hers.items['una conchiglia']).toMatchObject({
      by: { id: '1000' },
      group: { by: { username: 'Bob' } },
    });
    expect(hers.items['un sasso']).toBe(d.items['un sasso']);
  });

  it('is given, to each discovery kept without one, from the ownerships in a group known', () => {
    const kept = (day: number, chat: string | null) => {
      const { group: _, ...x } = withItemsFound(
        initialDiscoveries(),
        [{ item: 'x', via: 'drop' }],
        inChat(day, 'bob', chat)
      ).items['x'] as ItemDiscovery;
      return x;
    };
    const owned = (day: number, chat: string) => ({
      ...inChat(day, 'carol', chat),
      via: 'craft' as const,
    });
    const d = {
      items: {
        'un sasso': kept(5, '-1001'),
        'una conchiglia': kept(5, '@LoreGameBot'),
        'un vaso': kept(5, null),
        'un ramo': kept(5, '@LoreGameBot'),
        // Kept with one already, or with none known by an earlier migration.
        'una pigna': { ...kept(5, '@LoreGameBot'), group: owned(6, '-1001') },
        'un fico': { ...kept(5, '@LoreGameBot'), group: null },
      },
      recipes: {},
    } as unknown as Discoveries;
    const given = withGroupsKnown(d, [
      { item: 'una conchiglia', owned: owned(9, '-1001') },
      { item: 'una conchiglia', owned: owned(7, '#lobby') },
      { item: 'una conchiglia', owned: owned(8, '-1001') },
      // In a private chat: no group's.
      { item: 'un ramo', owned: owned(6, '@LoreGameBot') },
      { item: 'una pigna', owned: owned(5, '-1001') },
      { item: 'un fico', owned: owned(8, '-1001') },
    ]);
    expect(given.items['un sasso']?.group).toEqual(kept(5, '-1001'));
    expect(given.items['una conchiglia']?.group).toEqual(owned(7, '#lobby'));
    expect(given.items['un vaso']?.group).toBeNull();
    expect(given.items['un ramo']?.group).toBeNull();
    expect(given.items['una pigna']).toBe(d.items['una pigna']);
    expect(given.items['un fico']?.group).toEqual(owned(8, '-1001'));
    expect(discoveriesSchema.safeParse(JSON.parse(JSON.stringify(given))).success).toBe(true);
    // Each with one, or none to find: the same discoveries.
    expect(withGroupsKnown(given, [])).toBe(given);
  });
});
