/**
 * What a creation tells, kept by `loregame-state` (docs/game-bots.md §5.13, §5.14, §6, §6.4): every
 * kind the parser can publish read by every schema of the state's, a recipe's facts, what equipment,
 * a guardian and an item made usable keep, a refusal's evidence, and the backfill's facts. Invented
 * players and items.
 */
import { type BusEvent, parseManifest } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import { createdFactsIn } from './backfill.ts';
import { CREATION_KINDS } from './creations.ts';
import { FLOW_KINDS, GENERATORS } from './generators.ts';
import {
  CREATED_FACTS_EVENT,
  creationEventSchema,
  generatedSchema,
  held,
  initialState,
  inventoryOfPlayer,
  type LoreState,
  playerOf,
  recipeOf,
  recipesOf,
  reduce,
  sightingOf,
  stateSchema,
} from './loregame-state.ts';
import { loregamePlugin } from './plugins/loregame.ts';

const T = Date.parse('2026-11-06T12:00:00Z');
const MIN = 60_000;
const GROUP = '-1001';
const BOB = { id: '2001' };
const CAROL = { id: '2002' };
const PRODUCT = 'il brodo segreto';

const ev = (type: string, min: number, p: Record<string, unknown>): BusEvent =>
  ({
    type: `loregame.${type}`,
    t: T + min * MIN,
    chat: GROUP,
    player: BOB,
    owner: false,
    ...p,
  }) as unknown as BusEvent;
const item = (name: string, o: Record<string, unknown> = {}) => ({
  item: name,
  qty: 1,
  rarity: 'B1',
  tags: [] as string[],
  level: null,
  ...o,
});
const generated = (kind: string, min: number, o: Record<string, unknown> = {}): BusEvent =>
  ev('generated', min, {
    kind,
    name: `un ${kind}`,
    code: 'B1',
    gained: null,
    reward: 0,
    cost: 0,
    removed: null,
    text: null,
    answer: String(100 + min),
    ...o,
  });
const RAPA = item('una rapa');
const PENTOLA = item('una pentola', { rarity: 'B2', tags: ['usabile'] });
const zuppa = (min: number, o: Record<string, unknown> = {}): BusEvent =>
  generated('recipe', min, {
    name: 'La zuppa',
    code: 'L2',
    gained: item(PRODUCT, { rarity: 'L2' }),
    used: [RAPA, PENTOLA],
    cost: 30,
    text: 'e mescoli.',
    ...o,
  });
const list = (min: number, lacking: number | null, player = BOB): BusEvent =>
  ev('recipes', min, {
    player,
    recipes: [{ name: 'La zuppa', level: 2, lacking, starred: lacking === null }],
  });
const zaino = (min: number, items: unknown[], player = BOB): BusEvent =>
  ev('inventory', min, {
    player,
    filter: null,
    items,
    cut: false,
    page: { first: true, last: true },
    message: String(min),
  });
const craft = (min: number, o: Record<string, unknown> = {}): BusEvent =>
  ev('recipeMade', min, {
    player: CAROL,
    used: [RAPA, PENTOLA],
    made: item(PRODUCT, { rarity: 'L2' }),
    story: 'e mescoli.',
    answer: String(min),
    ...o,
  });
const after = (events: readonly BusEvent[], from: LoreState = initialState()): LoreState => {
  const s = events.reduce(reduce, from);
  expect(stateSchema.safeParse(s).success).toBe(true);
  return s;
};
const bare = ({ item, rarity, tags }: typeof RAPA) => ({ item, rarity, tags });
const TAKES = [bare(RAPA), bare(PENTOLA)];

describe('every kind the parser publishes', () => {
  const schema = parseManifest(loregamePlugin.manifest).events?.[
    'loregame.generated'
  ] as unknown as {
    shape: { kind: { options: string[] } };
    safeParse: (v: unknown) => { success: boolean };
  };

  it('is accepted by every schema of the state that reads the event', () => {
    const kinds = schema.shape.kind.options;
    expect(kinds).toEqual([...FLOW_KINDS]);
    expect([...CREATION_KINDS]).toEqual(kinds);
    expect(Object.keys(GENERATORS)).toEqual(kinds);
    for (const kind of kinds) {
      const e = generated(kind, 1);
      const { type: _, t: __, ...payload } = e;
      expect(schema.safeParse(payload).success, kind).toBe(true);
      expect(creationEventSchema.safeParse(e).success, kind).toBe(true);
      expect(generatedSchema.safeParse({ ...e, player: '2001' }).success, kind).toBe(true);
      // Whatever it makes, its generator is gone and its creation kept.
      const generator = GENERATORS[kind as keyof typeof GENERATORS];
      const s = after([zaino(0, [item(generator, { qty: 2, rarity: 'X' })]), e]);
      expect(inventoryOfPlayer(s, '2001')?.items[generator], kind).toMatchObject({
        qty: 1,
        exact: true,
      });
      expect(Object.values(s.creations), kind).toMatchObject([{ kind }]);
    }
  });
});

describe('a recipe created', () => {
  it('has its ingredients and level at once, and what it gives apart from what a craft showed', () => {
    const s = after([zuppa(0)]);
    expect(s.recipes['La zuppa']).toEqual({
      level: 2,
      ingredients: TAKES,
      made: null,
      as_of: new Date(T).toISOString(),
    });
    expect(recipesOf(s, undefined)['La zuppa']).toMatchObject({
      made: null,
      gives: { item: PRODUCT, rarity: 'L2' },
    });
    // Its product is told nowhere else: not catalogued, held by no one, discovered by no one.
    expect(Object.keys(s.catalogue).sort()).toEqual(['una pentola', 'una rapa']);
    expect(s.discoveries.items).toEqual({});
    expect(inventoryOfPlayer(s, '2001')?.items).toEqual({});
    expect(held(s)).toEqual({});
  });

  it('costs its author its generator and coins, never the ingredients, nor gives them the product', () => {
    const start = after([
      zaino(0, [item(GENERATORS.recipe, { rarity: 'X' }), RAPA, PENTOLA]),
      ev('profile', 0, {}),
    ]);
    const bob = playerOf(start, '2001');
    if (bob === null) throw new Error('bob');
    const stats = { coins: { value: 100, exact: true, as_of: new Date(T).toISOString() } };
    const s = after([zuppa(1)], {
      ...start,
      players: { ...start.players, '2001': { ...bob, stats } },
    });
    expect(playerOf(s, '2001')?.stats['coins']).toMatchObject({ value: 70, exact: true });
    const items = inventoryOfPlayer(s, '2001')?.items ?? {};
    expect(items[GENERATORS.recipe]).toMatchObject({ qty: 0 });
    expect(items['una rapa']).toMatchObject({ qty: 1, exact: true });
    expect(items['una pentola']).toMatchObject({ qty: 1, exact: true });
    expect(items).not.toHaveProperty(PRODUCT);
  });

  it('is told anew by an answer or a craft, never undone by a list, nor by its creation', () => {
    let s = after([zuppa(0), list(1, 2)]);
    expect(s.recipes['La zuppa']).toMatchObject({ level: 2, ingredients: TAKES });
    // The game renamed an item: the answer's word stands, a creation told again changes nothing.
    const renamed = item('una rapa bianca');
    s = after([ev('recipe', 2, { name: 'La zuppa', lacking: [renamed], held: [PENTOLA] })], s);
    const now = [bare(renamed), bare(PENTOLA)];
    expect(s.recipes['La zuppa']?.ingredients).toEqual(now);
    s = after([zuppa(0), list(3, 1)], s);
    expect(s.recipes['La zuppa']?.ingredients).toEqual(now);
    expect(recipeOf(s, 'La zuppa')).toMatchObject({ gives: { item: PRODUCT }, made: null });
  });

  it('is not kept from before the season', () => {
    const start = initialState();
    const since = new Date(T + 5 * MIN).toISOString();
    const s = after([zuppa(0)], { ...start, season: { ...start.season, since } });
    expect(s.recipes).toEqual({});
    expect(s.creations).toEqual({});
  });

  it('is known by a craft of it, by its creation’s product, else by its story', () => {
    // Listed blank, its ingredients never told: matched by what its creation gives.
    const blank = after([zuppa(0, { used: [] }), list(1, 2)]);
    expect(blank.recipes['La zuppa']?.ingredients).toEqual([]);
    const madeOf = (s: LoreState) => ({
      recipe: s.recipes['La zuppa'],
      carol: playerOf(s, '2002')?.recipes['La zuppa'],
      found: s.discoveries.recipes['La zuppa'],
    });
    expect(madeOf(after([craft(2, { story: null })], blank))).toMatchObject({
      recipe: { ingredients: TAKES, made: { item: PRODUCT } },
      carol: { starred: true, lacking: null },
      found: { recipe: 'La zuppa' },
    });
    // Its product renamed since: by the story its creation recites.
    const renamed = craft(2, { made: item('il brodo svelato', { rarity: 'L2' }) });
    expect(madeOf(after([renamed], blank))).toMatchObject({
      recipe: { ingredients: TAKES, made: { item: 'il brodo svelato' } },
      carol: { starred: true },
    });
    // Neither: no recipe's.
    const other = after([craft(2, { made: item('un falò'), story: 'e bruci.' })], blank);
    expect(madeOf(other)).toMatchObject({ recipe: { ingredients: [], made: null } });
    expect(madeOf(other).carol).toBeUndefined();
  });

  it('is the game’s once made, known until then by its creation alone', () => {
    // A state that kept the creation without its recipe.
    const s = after([craft(2)], { ...after([zuppa(0)]), recipes: {} });
    expect(s.recipes['La zuppa']).toMatchObject({ level: 2, made: { item: PRODUCT } });
  });
});

describe('what the other kinds tell', () => {
  const level = { low: 4, high: 9 };
  const sword = item('una spada di legno', { rarity: 'B3', tags: ['equipaggiabile 🗡'], level });

  it('keeps the level of the equipment it gives', () => {
    for (const kind of ['equipment', 'blueprint']) {
      const s = after([generated(kind, 0, { name: sword.item, gained: sword })]);
      expect(inventoryOfPlayer(s, '2001')?.items[sword.item]).toMatchObject({ qty: 1, level });
    }
  });

  it('tags an item made usable, in the catalogue and in every inventory, once', () => {
    const s = after([
      zaino(0, [RAPA]),
      zaino(0, [RAPA], CAROL),
      generated('utility', 1, { name: 'una rapa', code: null, what: "l'audio", content: null }),
    ]);
    expect(s.catalogue['una rapa']?.tags).toEqual(['usabile']);
    for (const p of ['2001', '2002'])
      expect(inventoryOfPlayer(s, p)?.items['una rapa']?.tags).toEqual(['usabile']);
    const again = after([generated('utility', 2, { name: 'una rapa', code: null })], s);
    expect(again.catalogue['una rapa']?.tags).toEqual(['usabile']);
    // One never seen: no entry made of a name alone.
    const unseen = after([generated('utility', 0, { name: 'una pigna', code: null })]);
    expect(unseen.catalogue).toEqual({});
  });

  it('keeps what an item made usable holds, and the place a guardian was made at', () => {
    const content = {
      chat: GROUP,
      message: '9',
      media: null,
      kind: 'text',
      text: 'Ciao a chi mi usa.',
      file: null,
    };
    const place = { name: 'Il Bosco Inventato', code: 'B2' };
    const s = after([
      generated('utility', 0, { what: 'il messaggio', content }),
      generated('guardian', 1, { name: 'Gino 🐸', code: 'L3', answer: '1' }),
      ev('travel', 2, { kind: 'here', place, exits: [], requirements: null, answer: '2' }),
      generated('guardian', 3, { name: 'Rino 🦏', code: 'L4', answer: '3' }),
    ]);
    expect(s.creations['-1001/100']).toMatchObject({ kind: 'utility', content });
    expect(s.creations['-1001/1']).toMatchObject({ name: 'Gino 🐸', place: null });
    expect(s.creations['-1001/3']).toMatchObject({ name: 'Rino 🦏', place: 'B2' });
  });
});

describe('a refusal in a generator’s flow', () => {
  const refused = (o: Record<string, unknown>): BusEvent =>
    ev('flowRefused', 5, {
      flow: 'recipe',
      step: 'refusal',
      reason: 'item',
      command: true,
      cost: null,
      message: '5',
      ...o,
    });

  it('tells no generator held, to its own command alone', () => {
    const s = after([zaino(0, [item(GENERATORS.recipe, { qty: 2, rarity: 'X' })])]);
    const count = (e: BusEvent) =>
      inventoryOfPlayer(after([e], s), '2001')?.items[GENERATORS.recipe]?.qty;
    expect(count(refused({}))).toBe(0);
    expect(count(refused({ command: false }))).toBe(2);
    expect(count(refused({ flow: 'story' }))).toBe(2);
    expect(count(refused({ flow: null }))).toBe(2);
    expect(count(refused({ reason: 'level', level: 4 }))).toBe(2);
    const none = after([refused({})], s);
    expect(after([refused({})], none)).toBe(none);
  });

  it('tells coins fewer than the cost confirmed, how many not known', () => {
    const start = after([zaino(0, [])]);
    const bob = playerOf(start, '2001');
    if (bob === null) throw new Error('bob');
    const with_ = (value: number): LoreState => ({
      ...start,
      players: {
        ...start.players,
        '2001': { ...bob, stats: { coins: { value, exact: true, as_of: '' } } },
      },
    });
    const coins = (value: number, o: Record<string, unknown>) =>
      playerOf(after([refused({ reason: 'coins', command: false, ...o })], with_(value)), '2001')
        ?.stats['coins'];
    expect(coins(100, { coins: 60, cost: 60 })).toMatchObject({ value: 59, exact: false });
    expect(coins(40, { coins: 60, cost: 60 })).toMatchObject({ value: 40, exact: true });
    // Another amount than the one confirmed may be another command's.
    expect(coins(100, { coins: 60, cost: 50 })).toMatchObject({ value: 100, exact: true });
    expect(coins(100, { coins: 60 })).toMatchObject({ value: 100, exact: true });
  });
});

describe('the facts the log tells of the creations', () => {
  const level = { low: 4, high: 9 };
  const sword = item('una spada di legno', { rarity: 'B3', level });
  const turn = (min: number, code: string, player = BOB): BusEvent =>
    ev('playerTurn', min, {
      player,
      command: '/lore',
      outcome: { kind: 'nothing', bot: 'LoreGameBot', place: { name: 'Un posto', code } },
      message: '1',
      answer: String(min),
    });
  const guardian = (min: number, player = BOB) =>
    generated('guardian', min, { player, name: `Gino ${String(min)}`, code: 'L3' });
  const facts = (events: readonly BusEvent[]): BusEvent =>
    ({
      type: CREATED_FACTS_EVENT,
      t: T + 9000 * MIN,
      ...createdFactsIn(events, sightingOf),
      playback: true,
    }) as unknown as BusEvent;
  const log = [
    zuppa(0),
    generated('equipment', 1, { name: sword.item, gained: sword }),
    turn(2, 'B1'),
    guardian(3),
    turn(4, 'B1'),
    // Moved between: not told. Then none after it.
    guardian(5),
    turn(6, 'B2'),
    guardian(7),
    turn(5000, 'B2'),
    guardian(8, CAROL),
  ];

  it('fills what the state lacks, and only that, once', () => {
    const full = after([zaino(0, []), ...log, list(20, 2)]);
    // As a state kept it that dropped them.
    const lost: LoreState = {
      ...full,
      recipes: {
        'La zuppa': {
          level: null,
          ingredients: [],
          made: null,
          as_of: full.recipes['La zuppa']!.as_of,
        },
      },
      creations: Object.fromEntries(
        Object.entries(full.creations).map(([id, { place: _, gives: __, ...c }]) => [id, c])
      ),
      players: Object.fromEntries(
        Object.entries(full.players).map(([k, p]) => [
          k,
          {
            ...p,
            inventory: {
              ...p.inventory,
              items: Object.fromEntries(
                Object.entries(p.inventory.items).map(([n, { level: _, ...h }]) => [n, h])
              ),
            },
          },
        ])
      ),
    };
    const s = after([facts(log)], lost);
    expect(s.recipes).toEqual({
      'La zuppa': { ...lost.recipes['La zuppa'], level: 2, ingredients: TAKES },
    });
    expect(s.creations['-1001/100']).toMatchObject({ gives: PRODUCT });
    expect(inventoryOfPlayer(s, '2001')?.items[sword.item]).toMatchObject({ qty: 1, level });
    const places = [3, 5, 7, 8].map((n) => s.creations[`-1001/${String(100 + n)}`]?.place);
    expect(places).toEqual(['B1', undefined, undefined, undefined]);
    // Nothing else moved: no coins, generators nor counts.
    expect(playerOf(s, '2001')).toEqual({
      ...playerOf(lost, '2001'),
      inventory: inventoryOfPlayer(s, '2001'),
    });
    expect({ ...s, recipes: 0, creations: 0, players: 0 }).toEqual({
      ...lost,
      recipes: 0,
      creations: 0,
      players: 0,
    });
    expect(after([facts(log)], s)).toBe(s);
    expect(after([facts([])], lost)).toBe(lost);
  });

  it('keeps an answer’s ingredients, a listing’s level, and nothing of a season before', () => {
    const other = item('una rapa bianca');
    const known = after([
      zuppa(0),
      ev('recipe', 1, { name: 'La zuppa', lacking: [other], held: [] }),
      zaino(2, [{ ...sword, level: { low: 1, high: 2 } }]),
    ]);
    const s = after([facts(log)], known);
    expect(s.recipes['La zuppa']?.ingredients).toEqual([bare(other)]);
    expect(inventoryOfPlayer(s, '2001')?.items[sword.item]?.level).toEqual({ low: 1, high: 2 });
    const start = initialState();
    const since = new Date(T + 100 * MIN).toISOString();
    const later = { ...start, season: { ...start.season, since } };
    expect(after([facts(log)], later)).toBe(later);
  });
});
