import { describe, expect, it } from 'vitest';
import {
  ladderOfAlignment,
  recipesForWalk,
  walkDown,
  type Walker,
  type WalkPlace,
  type WalkRecipe,
  walkUp,
  type WalkWorld,
} from './walk.ts';

// Invented places, items and recipes.
const AT = '2026-01-01T00:00:00.000Z';
const item = (name: string) => ({ item: name, rarity: 'B1', tags: [], level: null });
const place = (
  code: string,
  o: { level?: number | null; items?: string[]; guardians?: string[]; told?: boolean } = {}
): WalkPlace => ({
  name: `Il Posto ${code}`,
  level: o.level === undefined ? Number(code.slice(1)) : o.level,
  items: (o.items ?? []).map(item),
  guardians: o.guardians ?? [],
  exits: [],
  requirements_as_of: o.told === false ? null : AT,
});
const recipe = (name: string, made: string, ingredients: string[]): WalkRecipe => ({
  name,
  made,
  ingredients: ingredients.map((i) => ({ item: i })),
});

/** B1–B5, each asking one stone; B3 a cone too. */
const PLACES: Record<string, WalkPlace> = {
  B1: place('B1', { items: ['un sasso'] }),
  B2: place('B2', { items: ['un sasso'] }),
  B3: place('B3', { items: ['un sasso', 'una pigna'] }),
  B4: place('B4', { items: ['un sasso'] }),
  B5: place('B5', { items: ['una gemma finta'], guardians: ['B4'] }),
};
const world = (o: Partial<WalkWorld> = {}): WalkWorld => ({
  places: PLACES,
  guardians: { B4: true },
  recipes: [],
  ...o,
});
const walker = (
  items: Record<string, number | { qty: number; exact: boolean }>,
  o: Partial<Walker> = {}
): Walker => ({
  ladder: 'B',
  at: 'B1',
  level: 9,
  whole: true,
  items: Object.fromEntries(
    Object.entries(items).map(([n, h]) => [n, typeof h === 'number' ? { qty: h, exact: true } : h])
  ),
  ...o,
});

describe('the walk up', () => {
  it('crafts an item it lacks from a recipe, its ingredients taken from the same copy', () => {
    // A leaf and a twig make a stone; two stones held, a third crafted: B2–B4, the cone held.
    const recipes = [recipe('La pietra', 'un sasso', ['una foglia', 'un ramo'])];
    const up = walkUp(
      world({ recipes }),
      walker({ 'un sasso': 2, 'una foglia': 1, 'un ramo': 1, 'una pigna': 1 })
    );
    expect(up).toMatchObject({
      path: ['B2', 'B3', 'B4'],
      reached: { code: 'B4', step: 4 },
      crafted: ['La pietra'],
      unsure: [],
      next: {
        code: 'B5',
        needs: [{ item: 'una gemma finta', held: 'missing', sure: true, crafts: [] }],
        lacking: [item('una gemma finta')],
        sure: true,
      },
    });
  });

  it('tells what each step it entered took, as drawn from the copy there', () => {
    // B2 takes a stone held, B3 a stone crafted from a leaf and a twig, and a cone per a floor; B4 stops.
    const recipes = [recipe('La pietra', 'un sasso', ['una foglia', 'un ramo'])];
    const up = walkUp(
      world({ recipes }),
      walker({
        'un sasso': 1,
        'una foglia': 1,
        'un ramo': 1,
        'una pigna': { qty: 1, exact: false },
      })
    );
    expect(up.path).toEqual(['B2', 'B3']);
    expect(up.steps).toEqual([
      {
        code: 'B2',
        name: 'Il Posto B2',
        level: 2,
        level_told: true,
        level_ok: true,
        guardians: [],
        needs: [{ ...item('un sasso'), held: 'held-exact', sure: true, crafts: [], craft: null }],
      },
      {
        code: 'B3',
        name: 'Il Posto B3',
        level: 3,
        level_told: true,
        level_ok: true,
        guardians: [],
        needs: [
          {
            ...item('un sasso'),
            held: 'craftable',
            sure: true,
            crafts: ['La pietra'],
            craft: {
              recipe: 'La pietra',
              uses: [
                { item: 'una foglia', held: 'held-exact', sure: true, craft: null },
                { item: 'un ramo', held: 'held-exact', sure: true, craft: null },
              ],
            },
          },
          { ...item('una pigna'), held: 'held-floor', sure: false, crafts: [], craft: null },
        ],
      },
    ]);
    expect(up.next).toMatchObject({ code: 'B4', lacking: [item('un sasso')] });
    // A guardian asked and made is among what the step took.
    const guarded = walkUp(
      world({ places: { B4: PLACES.B4 as WalkPlace, B5: place('B5', { guardians: ['B4'] }) } }),
      walker({}, { at: 'B4', level: null })
    );
    expect(guarded.steps).toMatchObject([{ code: 'B5', guardians: ['B4'], level_ok: null }]);
  });

  it('crafts through a chain, and spends an ingredient on one need alone', () => {
    // A gem from a stone and a pebble; a pebble from a leaf and a twig. B5 asks the gem.
    const places = { B4: PLACES.B4 as WalkPlace, B5: place('B5', { items: ['una gemma finta'] }) };
    const recipes = [
      recipe('La gemma', 'una gemma finta', ['un sasso', 'un sassolino']),
      recipe('Il sassolino', 'un sassolino', ['una foglia', 'un ramo']),
    ];
    const up = walkUp(
      world({ places, recipes }),
      walker({ 'un sasso': 1, 'una foglia': 1, 'un ramo': 1 }, { at: 'B4' })
    );
    expect(up).toMatchObject({
      path: ['B5'],
      top: true,
      crafted: ['Il sassolino', 'La gemma'],
    });
    // B4 again first: its stone is the one the gem needed.
    const again = walkUp(
      world({ places: { ...places, B3: place('B3') }, recipes }),
      walker({ 'un sasso': 1, 'una foglia': 1, 'un ramo': 1 }, { at: 'B3' })
    );
    expect(again).toMatchObject({
      path: ['B4'],
      next: {
        code: 'B5',
        needs: [{ held: 'missing', sure: true }],
      },
    });
  });

  it('tells the craft tree it used: each ingredient as drawn from the copy', () => {
    // B5 asks the gem and a bone: the gem crafted from a stone held and a pebble crafted in turn
    // from a leaf held per a floor and a twig; the bone missing, so the walk stops there.
    const places = {
      B4: PLACES.B4 as WalkPlace,
      B5: place('B5', { items: ['una gemma finta', 'un osso'] }),
    };
    const recipes = [
      recipe('La gemma', 'una gemma finta', ['un sasso', 'un sassolino']),
      recipe('Il sassolino', 'un sassolino', ['una foglia', 'un ramo']),
    ];
    const up = walkUp(
      world({ places, recipes }),
      walker({ 'un sasso': 1, 'una foglia': { qty: 2, exact: false }, 'un ramo': 1 }, { at: 'B4' })
    );
    expect(up.next?.needs).toEqual([
      {
        ...item('una gemma finta'),
        held: 'craftable',
        sure: false,
        crafts: ['Il sassolino', 'La gemma'],
        craft: {
          recipe: 'La gemma',
          uses: [
            { item: 'un sasso', held: 'held-exact', sure: true, craft: null },
            {
              item: 'un sassolino',
              held: 'craftable',
              sure: false,
              craft: {
                recipe: 'Il sassolino',
                uses: [
                  { item: 'una foglia', held: 'held-floor', sure: false, craft: null },
                  { item: 'un ramo', held: 'held-exact', sure: true, craft: null },
                ],
              },
            },
          ],
        },
      },
      { ...item('un osso'), held: 'missing', sure: true, crafts: [], craft: null },
    ]);
  });

  it('classifies each item a step takes, and how sure it is', () => {
    const places = {
      B1: place('B1'),
      B2: place('B2', {
        items: ['un sasso', 'una pigna', 'una gemma finta', 'un osso', 'un fico'],
      }),
    };
    const recipes = [
      recipe('La gemma', 'una gemma finta', ['una foglia']),
      recipe('Il fico', 'un fico', ['un ramo']),
    ];
    const up = walkUp(
      world({ places, recipes }),
      walker({
        'un sasso': 1,
        'una pigna': { qty: 2, exact: false },
        'una foglia': { qty: 1, exact: false },
        'un osso': { qty: 0, exact: false },
      })
    );
    expect(up.next).toMatchObject({
      needs: [
        { item: 'un sasso', held: 'held-exact', sure: true },
        { item: 'una pigna', held: 'held-floor', sure: false },
        { item: 'una gemma finta', held: 'craftable', sure: false, crafts: ['La gemma'] },
        { item: 'un osso', held: 'missing', sure: false },
        { item: 'un fico', held: 'missing', sure: true },
      ],
      lacking: [item('un osso'), item('un fico')],
      unsure: [item('un osso')],
      sure: true,
    });
    // An inventory not listed whole: what it names none of may be held.
    const loose = walkUp(
      world({ places: { B1: place('B1'), B2: place('B2', { items: ['un fico'] }) }, recipes }),
      walker({}, { whole: false })
    );
    expect(loose.next).toMatchObject({
      needs: [{ held: 'missing', sure: false }],
      unsure: [item('un fico')],
      sure: false,
    });
  });

  it('tells crafted from exact counts, and items taken on a floor', () => {
    const places = { B1: place('B1'), B2: place('B2', { items: ['una gemma finta', 'un sasso'] }) };
    const recipes = [recipe('La gemma', 'una gemma finta', ['una foglia'])];
    const up = walkUp(
      world({ places, recipes }),
      walker({ 'una foglia': 1, 'un sasso': { qty: 1, exact: false } })
    );
    expect(up).toMatchObject({ path: ['B2'], top: true, unsure: [item('un sasso')] });
  });

  it('tries the next recipe when one cannot be made, and never crafts round a cycle', () => {
    const places = { B1: place('B1'), B2: place('B2', { items: ['un sasso'] }) };
    const recipes = [
      recipe('Il ciclo', 'un sasso', ['un sassolino']),
      recipe('Il ritorno', 'un sassolino', ['un sasso']),
      recipe('La pietra', 'un sasso', ['una foglia', 'un ramo']),
    ];
    expect(
      walkUp(world({ places, recipes }), walker({ 'una foglia': 1, 'un ramo': 1 }))
    ).toMatchObject({ path: ['B2'], crafted: ['La pietra'] });
    // Nothing to make it from: missing, and sure, every way tried being sure.
    expect(walkUp(world({ places, recipes }), walker({ 'una foglia': 1 })).next).toMatchObject({
      needs: [{ held: 'missing', sure: true }],
    });
  });

  it('keeps the level gate, the guardians and the unknowns', () => {
    expect(walkUp(world(), walker({ 'un sasso': 9 }, { level: 1 })).next).toMatchObject({
      code: 'B2',
      level_ok: false,
      sure: true,
    });
    expect(
      walkUp(world(), walker({ 'un sasso': 9, 'una pigna': 1 }, { level: null }))
    ).toMatchObject({ reached: { code: 'B4' }, next: { code: 'B5', level_ok: null } });
    expect(
      walkUp(
        world({ guardians: {} }),
        walker({ 'un sasso': 9, 'una pigna': 1, 'una gemma finta': 1 })
      )
    ).toMatchObject({ reached: { code: 'B4' }, unknown: 'guardian', next: { sure: false } });
    expect(
      walkUp(world({ guardians: { B4: false } }), walker({ 'un sasso': 9, 'una pigna': 1 }))
    ).toMatchObject({ next: { guardians: ['B4'], sure: true }, unknown: null });
    expect(
      walkUp(world({ places: { ...PLACES, B2: place('B2', { told: false }) } }), walker({}))
    ).toMatchObject({ unknown: 'requirements', next: { code: 'B2', needs: [], sure: false } });
    expect(walkUp(world(), walker({}, { at: 'casa' })).unknown).toBe('location');
  });
});

describe('the walk down and back', () => {
  it('finds the deepest step it can go down to and back', () => {
    // From B4: B3, B2 down, then B3, B4 back: four stones, two cones; B1 and back asks six.
    const r = walkDown(world(), walker({ 'un sasso': 5, 'una pigna': 2 }, { at: 'B4' }));
    expect(r).toMatchObject({
      deepest: { code: 'B2', step: 2 },
      path: ['B3', 'B2', 'B3', 'B4'],
      next: { depth: 1, code: 'B4', lacking: [item('un sasso')] },
      bottom: false,
      unknown: null,
    });
    // Six stones: down to B1 and back; nothing below it.
    expect(
      walkDown(world(), walker({ 'un sasso': 6, 'una pigna': 2 }, { at: 'B4' }))
    ).toMatchObject({
      deepest: { code: 'B1', step: 1 },
      path: ['B3', 'B2', 'B1', 'B2', 'B3', 'B4'],
      next: null,
      bottom: true,
    });
  });

  it('tells no depth when not even the step below and back can be walked', () => {
    // Down to B3 takes a stone and the cone; back to B4 a stone.
    expect(
      walkDown(world(), walker({ 'un sasso': 1, 'una pigna': 1 }, { at: 'B4' }))
    ).toMatchObject({ deepest: null, path: [], next: { depth: 3, code: 'B4' } });
    expect(walkDown(world(), walker({}, { at: 'B1' }))).toMatchObject({
      deepest: null,
      bottom: true,
    });
  });

  it('crafts on the way, checks the level both ways, and stops on the unknown', () => {
    const recipes = [recipe('La pietra', 'un sasso', ['una foglia'])];
    expect(walkDown(world({ recipes }), walker({ 'una foglia': 2 }, { at: 'B2' }))).toMatchObject({
      deepest: { code: 'B1' },
      crafted: ['La pietra', 'La pietra'],
    });
    // Back at B2 they need its level: theirs is 1 (a place they stand at, told so).
    expect(walkDown(world(), walker({ 'un sasso': 9 }, { at: 'B2', level: 1 }))).toMatchObject({
      deepest: null,
      next: { depth: 1, code: 'B2', level_ok: false },
    });
    const untold = { ...PLACES, B2: place('B2', { told: false }) };
    expect(walkDown(world({ places: untold }), walker({}, { at: 'B3' }))).toMatchObject({
      deepest: null,
      unknown: 'requirements',
      next: { code: 'B2', depth: 2 },
    });
    expect(
      walkDown(world(), walker({ 'un sasso': { qty: 2, exact: false } }, { at: 'B2' }))
    ).toMatchObject({ deepest: { code: 'B1' }, unsure: [item('un sasso'), item('un sasso')] });
  });

  it('walks their own ladder alone', () => {
    expect(walkDown(world(), walker({}, { at: 'N2' })).unknown).toBe('off ladder');
    expect(walkDown(world(), walker({}, { at: 'casa' })).unknown).toBe('location');
    // A gap in the ladder is its bottom, as far as the places are known.
    const gap = { B3: PLACES.B3 as WalkPlace, B4: PLACES.B4 as WalkPlace };
    expect(
      walkDown(world({ places: gap }), walker({ 'un sasso': 2, 'una pigna': 1 }, { at: 'B4' }))
    ).toMatchObject({ deepest: { code: 'B3' }, bottom: true });
  });
});

describe('the walk’s inputs', () => {
  it('takes the state’s recipes it can craft, and a faction’s ladder', () => {
    const r = (made: string | null) => ({
      made: made === null ? null : { item: made, rarity: 'L1', tags: [] },
      ingredients: [{ item: 'una foglia', rarity: 'B1', tags: [] }],
    });
    expect(
      recipesForWalk({
        'La gemma': r('una gemma finta'),
        'Il segreto': r(null),
        'La vuota': { made: { item: 'un ramo' }, ingredients: [] },
      })
    ).toEqual([
      { name: 'La gemma', made: 'una gemma finta', ingredients: [{ item: 'una foglia' }] },
    ]);
    expect(['Bene', 'Male', 'Neutrale', 'Altro', 3].map(ladderOfAlignment)).toEqual([
      'B',
      'M',
      'N',
      null,
      null,
    ]);
  });
});
