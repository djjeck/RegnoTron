import { type BusEvent } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import { announce, reduce } from '#test/refs.ts';
import { accumuloReading } from './accumulo.ts';
import { BESTIARY_EVENT } from './bestiary.ts';
import { type DiscoveryVia } from './discoveries.ts';
import {
  AMEND_EVENT,
  banOf,
  bestiaryOf,
  BOT_EVENT,
  catalogueSeen,
  CONSUMES,
  creationOf,
  CREATIONS_EVENT,
  creationsOf,
  discoveriesView,
  discoveryOf,
  foldReadiness,
  FORWARDED_EVENT,
  freshness,
  groupFound,
  GUARDIAN_FORWARDED_EVENT,
  held,
  type Holding,
  IDENTIFIED_EVENT,
  initialPlayer,
  initialState,
  LORE_READINESS,
  type LoreState,
  markAt,
  ownedFound,
  peopleKept,
  playerOf,
  recipeMadeOf,
  recipeOf,
  recipesOf,
  reduce as reduceState,
  SEASON_EVENT,
  SIGHTINGS_EVENT,
  stateSchema,
  stepOf,
} from './loregame-state.ts';

const T = Date.parse('2026-11-06T12:00:00Z');
const turn = (outcome: unknown, t = T): BusEvent =>
  ({ type: 'loregame.turn', t, chat: '@LoreGameBot', outcome }) as unknown as BusEvent;
const gain = (item: string, extra: Record<string, unknown> = {}) =>
  turn({ kind: 'gain', bot: 'LoreGameBot', item, rarity: 'B1', tags: [], sure: true, ...extra });
/** A level-up, the owner's unless `player` names another, as the parser publishes it apart. */
const levelUp = (
  level: number,
  items: { item: string; qty: number; rarity: string; tags: string[] }[] = [],
  o: { t?: number; player?: string } = {}
): BusEvent =>
  ({
    type: 'loregame.levelUp',
    t: o.t ?? T,
    chat: o.player === undefined ? '@LoreGameBot' : '-1001',
    player: o.player ?? 'alice',
    owner: o.player === undefined,
    level,
    coins: 40,
    skillPoints: 1,
    items,
    other: [],
  }) as unknown as BusEvent;

describe('the loregame state', () => {
  it('starts empty, fits its schema, and applies the parser’s turns', () => {
    expect(stateSchema.safeParse(initialState()).success).toBe(true);
    expect(CONSUMES).toEqual([
      'loregame.turn',
      'loregame.ban',
      'loregame.unban',
      'loregame.accumulo',
      'loregame.playerTurn',
      'loregame.playerAccumulo',
      'loregame.training',
      'loregame.levelUp',
      'loregame.profile',
      'loregame.skills',
      'loregame.equipment',
      'loregame.inventory',
      'loregame.travel',
      'loregame.requirements',
      'loregame.gift',
      'loregame.renamed',
      'loregame.identified',
      'loregame.bot',
      'loregame.season',
      'loregame.reset',
      'loregame.sightings',
      'loregame.creations',
      'loregame.amendCreation',
      'loregame.forwarded',
      'loregame.guardianForwarded',
      'loregame.neutral',
      'loregame.market',
      'loregame.investments',
      'loregame.invest',
      'loregame.cashout',
      'loregame.company',
      'loregame.shop',
      'loregame.purchase',
      'loregame.generated',
      'loregame.content',
      'loregame.used',
      'loregame.usePicture',
      'loregame.recipes',
      'loregame.recipe',
      'loregame.recipeMade',
      'loregame.ingredients',
      'loregame.media',
      'loregame.bestiary',
      'loregame.health',
      'loregame.flow',
      'loregame.flowRefused',
      'loregame.createdFacts',
      'loregame.saved',
      'loregame.corrected',
      'loregame.names',
      'loregame.namesSeen',
      'loregame.missing',
      'loregame.menusSeen',
    ]);
  });

  it('adds a gain, its count one without one, and keeps the exactness it had', () => {
    const one = reduce(initialState(), gain('un sasso'));
    expect(one.inventory.items['un sasso']).toEqual({
      qty: 1,
      exact: false,
      date: '2026-11-06T12:00:00.000Z',
      via: 'drop',
      rarity: 'B1',
      tags: [],
    });
    expect(one.owner.as_of).toBe('2026-11-06T12:00:00.000Z');
    // A listing, later, will make a holding exact: a gain then adds to it exactly.
    const exact: LoreState = {
      ...one,
      inventory: {
        ...one.inventory,
        items: {
          'un sasso': { ...(one.inventory.items['un sasso'] as object), exact: true } as never,
        },
      },
    };
    const more = reduce(exact, gain('un sasso', { qty: 4, rarity: '', tags: ['usabile'] }));
    expect(more.inventory.items['un sasso']).toMatchObject({ qty: 5, exact: true, rarity: 'B1' });
    expect(more.inventory.held).toBe(1);
    expect(stateSchema.safeParse(more).success).toBe(true);
  });

  it('adds a level-up’s items as the level-up’s, from its own event alone, the owner’s only', () => {
    const dice = [{ item: 'un dado storto', qty: 3, rarity: 'M1', tags: [] }];
    // The turn that brought it still carries it in its outcome: it is not counted twice.
    const s = [gain('una pigna', { levelUp: { level: 4, items: dice } }), levelUp(4, dice)].reduce(
      reduce,
      initialState()
    );
    expect(held(s)).toEqual({ 'una pigna': 1, 'un dado storto': 3 });
    expect(s.inventory.items['un dado storto']).toMatchObject({ via: 'level-up', qty: 3 });
    // Another player's gives the owner nothing.
    expect(held(reduce(initialState(), levelUp(4, dice, { player: 'bob' })))).toEqual({});
  });

  it('is the same state for what gains nothing, or reads wrong', () => {
    const s = initialState();
    for (const outcome of [
      { kind: 'nothing', bot: 'LoreGameBot', reason: 'cooldown', retryMs: 1000 },
      { kind: 'unknown', bot: 'LoreGameBot', text: 'boh' },
      { kind: 'gain', bot: 'LoreGameBot', item: '', rarity: 'B1', tags: [] },
      { kind: 'gain', bot: 'LoreGameBot', item: 'un sasso', qty: 0, rarity: 'B1', tags: [] },
      { kind: 'gain', item: 'un sasso', tags: 'no' },
      'a string',
      undefined,
    ])
      expect(reduce(s, turn(outcome))).toBe(s);
  });

  it('keeps an item named like an object’s own property, and the schema accepts it', () => {
    const s = reduce(reduce(initialState(), gain('__proto__')), gain('__proto__'));
    expect(Object.hasOwn(s.inventory.items, '__proto__')).toBe(true);
    expect(held(s)).toEqual({ ['__proto__']: 2 });
    expect(Object.keys(held(reduce(initialState(), gain('constructor'))))).toEqual(['constructor']);
    expect(stateSchema.safeParse(JSON.parse(JSON.stringify(s))).success).toBe(true);
  });

  it('counts only the items above zero as held', () => {
    const s = reduce(initialState(), gain('un sasso'));
    const spent: LoreState = {
      ...s,
      inventory: {
        ...s.inventory,
        items: { 'un sasso': { ...s.inventory.items['un sasso'], qty: 0 } as never },
      },
    };
    expect(held(spent)).toEqual({});
  });

  it('gives a changed section a delta, and a cut-off turn an uncertain inventory', () => {
    expect(freshness(gain('un sasso'), ['owner', 'inventory'])).toEqual({
      owner: 'delta',
      inventory: 'delta',
    });
    const cut = turn({ kind: 'nothing', bot: 'LoreGameBot', reason: 'truncated' });
    expect(freshness(cut, [])).toEqual({ inventory: 'uncertain' });
    expect(freshness(turn({ kind: 'nothing', bot: 'LoreGameBot', reason: 'lost' }), [])).toEqual(
      {}
    );
  });
});

const HOUR = 3_600_000;
const ban = (player: string, until: number | undefined, t = T, owner = false): BusEvent =>
  ({
    type: 'loregame.ban',
    t,
    chat: '-1001',
    player,
    owner,
    ...(until === undefined ? {} : { until }),
  }) as unknown as BusEvent;
const unban = (player: string, t = T): BusEvent =>
  ({ type: 'loregame.unban', t, chat: '-1001', player, owner: false }) as unknown as BusEvent;

describe('the loregame state’s bans', () => {
  it('holds a ban per player, with when it ends, and the owner’s name once told', () => {
    let s = reduce(initialState(), ban('bob', T + 5 * HOUR));
    s = reduce(s, ban('alice', T + HOUR, T + 60_000, true));
    expect(s.bans).toEqual({
      bob: { until: '2026-11-06T17:00:00.000Z', since: '2026-11-06T12:00:00.000Z' },
      alice: { until: '2026-11-06T13:00:00.000Z', since: '2026-11-06T12:01:00.000Z' },
    });
    expect(s.owner).toEqual({
      as_of: '2026-11-06T12:01:00.000Z',
      player: { username: 'alice' },
      flow: null,
    });
    expect(stateSchema.safeParse(s).success).toBe(true);
    expect(banOf(s)).toMatchObject({ until: '2026-11-06T13:00:00.000Z' });
    expect(banOf(s, 'bob')).toMatchObject({ until: '2026-11-06T17:00:00.000Z' });
    expect(banOf(s, 'carol')).toBeNull();
    expect(banOf(initialState())).toBeNull();
  });

  it('keeps a ban that states no end, changes one when the end moves, and ignores a repeat', () => {
    const open = reduce(initialState(), ban('bob', undefined));
    expect(open.bans['bob']).toMatchObject({ until: null });
    const moved = reduce(open, ban('bob', T + HOUR, T + 1000));
    expect(moved.bans['bob']).toEqual({
      until: '2026-11-06T13:00:00.000Z',
      since: '2026-11-06T12:00:01.000Z',
    });
    expect(reduce(moved, ban('bob', T + HOUR, T + 2000))).toBe(moved);
    // A ban that has ended by its own time is none.
    const none = initialState();
    expect(reduce(none, ban('bob', T - 1))).toBe(none);
  });

  it('ends a ban when the bot serves the player, and drops the ones that ran out by the time of any event', () => {
    let s = reduce(initialState(), ban('bob', T + 5 * HOUR));
    s = reduce(s, ban('carol', T + HOUR));
    expect(Object.keys(reduce(s, unban('bob')).bans)).toEqual(['carol']);
    expect(reduce(s, unban('dave'))).toBe(s);
    // Any event after the end drops the ban, a turn's too.
    const later = reduce(
      s,
      turn({ kind: 'nothing', bot: 'LoreGameBot', reason: 'lost' }, T + 2 * HOUR)
    );
    expect(Object.keys(later.bans)).toEqual(['bob']);
    expect(later.owner.as_of).toBe('2026-11-06T14:00:00.000Z');
  });

  it('serves players named like a prototype’s key', () => {
    let s = reduce(initialState(), ban('__proto__', T + HOUR));
    s = reduce(s, ban('constructor', T + HOUR));
    expect(Object.keys(s.bans)).toEqual(['__proto__', 'constructor']);
    expect(banOf(s, '__proto__')).not.toBeNull();
    expect(banOf(s, 'toString')).toBeNull();
    expect(Object.keys(reduce(s, unban('__proto__')).bans)).toEqual(['constructor']);
    expect(stateSchema.safeParse(s).success).toBe(true);
  });

  it('ignores a ban event that does not fit', () => {
    const bad = { type: 'loregame.ban', t: T, chat: '-1001' } as unknown as BusEvent;
    const s = initialState();
    expect(reduce(s, bad)).toBe(s);
  });

  it('announces each ban set or changed, and each ended, lifted or expired', () => {
    const s0 = initialState();
    const s1 = reduce(s0, ban('alice', T + HOUR, T, true));
    expect(announce(s0, s1, ban('alice', T + HOUR, T, true))).toEqual([
      {
        type: 'banned',
        payload: {
          player: { username: 'alice' },
          until: '2026-11-06T13:00:00.000Z',
          owner: true,
        },
      },
    ]);
    expect(announce(s1, s1, ban('alice', T + HOUR))).toEqual([]);
    const s2 = reduce(s1, unban('alice', T + 1000));
    expect(announce(s1, s2, unban('alice', T + 1000))).toEqual([
      {
        type: 'unbanned',
        payload: { player: { username: 'alice' }, owner: true, reason: 'lifted' },
      },
    ]);
    const e = turn({ kind: 'nothing', bot: 'LoreGameBot', reason: 'lost' }, T + 2 * HOUR);
    expect(announce(s1, reduce(s1, e), e)).toEqual([
      {
        type: 'unbanned',
        payload: { player: { username: 'alice' }, owner: true, reason: 'expired' },
      },
    ]);
  });

  it('marks the sections a ban changed a delta, as any event', () => {
    expect(freshness(ban('bob', T + HOUR), ['owner', 'bans'])).toEqual({
      owner: 'delta',
      bans: 'delta',
    });
  });
});

describe('the accumulo', () => {
  const MIN = 60_000;
  let at = T;
  /** A turn of the owner's with its place, as the parser reads one; `mark`: its accumulo line. */
  const lore = (mark?: 'sure' | 'quoted', extra: Record<string, unknown> = {}): BusEvent =>
    turn(
      {
        kind: 'gain',
        bot: 'LoreGameBot',
        item: 'un sasso',
        rarity: 'B1',
        tags: [],
        sure: true,
        place: { name: 'Il Bosco Inventato', code: 'B1' },
        ...(mark === undefined ? {} : { accumulo: { ready: true, sure: mark === 'sure' } }),
        ...extra,
      },
      (at += MIN)
    );
  /** The bot's answer to the owner's /accumulo. */
  const answer = (result: string, extra: Record<string, unknown> = {}): BusEvent =>
    ({
      type: 'loregame.accumulo',
      t: (at += MIN),
      chat: '@LoreGameBot',
      result,
      ...extra,
    }) as unknown as BusEvent;
  const run = (s: LoreState, ...events: BusEvent[]): LoreState => events.reduce(reduce, s);
  const kinds = (s: LoreState): string[] => s.accumulo.drift.map((d) => d.kind);
  /** A state that knows its accumulo holds `count` of `max`, from the bot's own counter. */
  const known = (count: number, max = 20): LoreState =>
    run(initialState(), answer('short', { count, max }));

  it('starts with nothing known, and counts a turn, but not a reply that is none', () => {
    const s0 = initialState();
    expect(stateSchema.safeParse(s0).success).toBe(true);
    expect(s0.accumulo).toEqual({
      as_of: null,
      count: 0,
      exact: false,
      max: null,
      ready: false,
      used_at: null,
      locked: null,
      drift: [],
    });
    const s = run(s0, lore(), lore(), lore('sure', { qty: 2 }));
    expect(s.accumulo).toMatchObject({ count: 3, exact: false, ready: true });
    // A "too soon", a fight lost without a place (older forms) and a ban charge nothing.
    const none = run(
      s,
      turn({ kind: 'nothing', bot: 'LoreGameBot', reason: 'cooldown' }, (at += MIN)),
      turn({ kind: 'banned', bot: 'LoreGameBot', until: T }, (at += MIN))
    );
    expect(none.accumulo).toBe(s.accumulo);
    // A fight lost is a turn all the same.
    const lost = run(
      initialState(),
      lore(undefined, { kind: 'nothing', reason: 'defeated', item: undefined })
    );
    expect(lost.accumulo.count).toBe(1);
  });

  it('takes the bot’s counter for the truth: exact from then on, and the maximum it states', () => {
    const s = known(7, 19);
    expect(s.accumulo).toMatchObject({ count: 7, exact: true, max: 19, ready: false });
    expect(s.owner.as_of).toBe(new Date(at).toISOString());
    // No drift when the count was only a floor and the bot says more: turns we missed.
    expect(
      run(initialState(), lore(), lore(), answer('short', { count: 9, max: 20 })).accumulo.drift
    ).toEqual([]);
    // Each turn adds one to it.
    expect(run(s, lore(), lore()).accumulo).toMatchObject({ count: 9, exact: true });
  });

  it('reports the bot’s counter when it is not ours: below a floor, or other than an exact count', () => {
    const floor = run(
      initialState(),
      lore(),
      lore(),
      lore(),
      answer('short', { count: 1, max: 20 })
    );
    expect(floor.accumulo.drift).toEqual([
      expect.objectContaining({ kind: 'count', counted: 3, said: 1, max: 20 }),
    ]);
    expect(floor.accumulo).toMatchObject({ count: 1, exact: true });
    // Exact: both ways. Turns we did not hear (another chat) raise it; a use we did not hear lowers it.
    const more = run(known(5), lore(), answer('short', { count: 9, max: 20 }));
    expect(more.accumulo.drift).toEqual([
      expect.objectContaining({ kind: 'count', counted: 6, said: 9 }),
    ]);
    const less = run(known(15), lore(), answer('short', { count: 2, max: 20 }));
    expect(kinds(less)).toEqual(['count']);
    // Agreeing is no news.
    expect(run(known(5), lore(), answer('short', { count: 6, max: 20 })).accumulo.drift).toEqual(
      []
    );
  });

  it('is ready on the bot’s word alone: a turn’s line, or a counter at its maximum', () => {
    // Our count reaching the maximum is not the bot's word: that is a disagreement, not a go.
    const counted = run(known(18), lore(), lore());
    expect(counted.accumulo).toMatchObject({ count: 20, ready: false });
    expect(kinds(counted)).toEqual(['late']);
    // The turn's line is.
    const told = run(known(18), lore(), lore('sure'));
    expect(told.accumulo).toMatchObject({ count: 20, ready: true });
    expect(told.accumulo.drift).toEqual([]);
    // The bot's own counter, at its maximum: "already ready".
    const idle = run(known(3), answer('idle', { count: 20, max: 20 }));
    expect(idle.accumulo).toMatchObject({ count: 20, exact: true, ready: true });
    // A line a story quotes (twice or more) is no word.
    const quoted = run(known(3), lore('quoted'));
    expect(quoted.accumulo).toMatchObject({ count: 4, ready: false });
    expect(quoted.accumulo.drift).toEqual([]);
    // Once full it stays so, line or not on the turns after (they carry it, but no news).
    expect(run(told, lore('sure'), lore('sure')).accumulo).toMatchObject({
      count: 22,
      ready: true,
    });
  });

  it('reports the line before our count gets there, and no line when it does', () => {
    const early = run(known(10), lore('sure'));
    expect(early.accumulo).toMatchObject({ count: 11, ready: true });
    expect(early.accumulo.drift).toEqual([
      expect.objectContaining({ kind: 'early', counted: 11, said: null, max: 20 }),
    ]);
    // Only against a count that is exact: a floor has nothing to say against the bot.
    expect(run(initialState(), lore('sure')).accumulo.drift).toEqual([]);
    // The maximum the bot stated is the one it is held to.
    expect(kinds(run(known(17, 19), lore('sure')))).toEqual(['early']);
    expect(kinds(run(known(18, 19), lore('sure')))).toEqual([]);
    expect(kinds(run(known(18, 19), lore()))).toEqual(['late']);
    // A turn cut off lost its ending with the line: it says nothing.
    const cut = lore(undefined, { kind: 'nothing', reason: 'truncated', item: undefined });
    expect(run(known(19), cut).accumulo).toMatchObject({ count: 20, ready: false, drift: [] });
  });

  it('reports a full accumulo that is not, without a use: the line gone, or the bot’s counter lower', () => {
    const full = run(known(19), lore('sure'));
    // The next turn has no line: it was used where we did not hear, and this is the first since.
    const lapsed = run(full, lore());
    expect(lapsed.accumulo).toMatchObject({ ready: false, count: 1, exact: false });
    expect(kinds(lapsed)).toEqual(['lapsed']);
    // Or the bot says "not yet": the line we trusted was a story's.
    const liar = run(known(3), lore('sure'), answer('short', { count: 4, max: 20 }));
    expect(liar.accumulo).toMatchObject({ ready: false, count: 4, exact: true });
    expect(kinds(liar)).toEqual(['early', 'not_ready']);
    // A quoted line on the turn after tells nothing either way.
    expect(run(full, lore('quoted')).accumulo).toMatchObject({ ready: true, count: 21 });
  });

  it('is emptied by a use, which the bot allowed with fewer turns than we count only when it never said', () => {
    const used = run(known(19), lore('sure'), answer('used'));
    expect(used.accumulo).toMatchObject({
      count: 0,
      exact: true,
      ready: false,
      locked: null,
      used_at: new Date(at).toISOString(),
    });
    expect(kinds(used)).toEqual([]);
    expect(run(used, lore()).accumulo.count).toBe(1);
    // Used though it never said so, and the count is short of the maximum.
    const early = run(known(12), answer('used'));
    expect(early.accumulo).toMatchObject({ count: 0, exact: true });
    expect(early.accumulo.drift).toEqual([
      expect.objectContaining({ kind: 'used_early', counted: 12, said: null }),
    ]);
    // A floor says nothing against it.
    expect(run(initialState(), lore(), answer('used')).accumulo.drift).toEqual([]);
  });

  it('is empty below the level, charges nothing until a turn reaches it, and keeps no stale line', () => {
    const locked = run(initialState(), lore(), lore(), answer('locked', { level: 4 }));
    expect(locked.accumulo).toMatchObject({ locked: 4, count: 0, exact: true, ready: false });
    // Turns under the level charge nothing.
    expect(run(locked, lore(), lore()).accumulo).toBe(locked.accumulo);
    expect(run(locked, lore(), levelUp(3)).accumulo).toBe(locked.accumulo);
    // The level-up that reaches it opens it, after the turn that brought it, which charges nothing;
    // and not exact. Another player's opens nothing.
    expect(run(locked, levelUp(4, [], { player: 'bob' })).accumulo).toBe(locked.accumulo);
    const open = run(locked, lore(), levelUp(4), lore());
    expect(open.accumulo).toMatchObject({ locked: null, count: 1, exact: false });
    // The bot's counter opens it too, and an answer with no level changes nothing.
    expect(run(locked, answer('short', { count: 0, max: 20 })).accumulo).toMatchObject({
      locked: null,
      exact: true,
    });
    const fresh = initialState();
    expect(run(fresh, answer('locked')).accumulo).toBe(fresh.accumulo);
  });

  it('reports a disagreement once, until something else differs, and keeps the latest ten', () => {
    // A player whose maximum is 19: the line comes at 19 against the 20 we hold, cycle after cycle.
    let s = known(18);
    for (let i = 0; i < 5; i++)
      s = run(
        s,
        lore('sure'),
        answer('used'),
        ...Array(18)
          .fill(0)
          .map(() => lore())
      );
    s = run(s, lore('sure'));
    expect(kinds(s)).toEqual(['early']);
    // A different count is news.
    s = run(
      s,
      answer('used'),
      ...Array(16)
        .fill(0)
        .map(() => lore()),
      lore('sure')
    );
    expect(s.accumulo.drift.map((d) => d.counted)).toEqual([19, 17]);
    // Only the ten latest are kept.
    let many = known(0);
    for (let i = 1; i <= 12; i++) many = run(many, answer('short', { count: i * 2, max: 20 }));
    expect(many.accumulo.drift).toHaveLength(10);
    expect(many.accumulo.drift.at(0)?.counted).toBe(4);
    expect(many.accumulo.drift.at(-1)?.said).toBe(24);
  });

  it('announces when it is full, when it is used and each disagreement, as the cause says', () => {
    const s0 = known(10);
    const e1 = lore('sure');
    const s1 = reduce(s0, e1);
    expect(announce(s0, s1, e1)).toEqual([
      { type: 'accumuloReady', payload: { count: 11, max: 20, via: 'turn' } },
      { type: 'accumuloDrift', payload: { kind: 'early', counted: 11, said: null, max: 20 } },
      // Its drop, the first seen in the game, and so its discovery (#22).
      { type: 'itemsCatalogued', payload: { items: [expect.objectContaining({ via: 'drop' })] } },
      { type: 'discovery', payload: expect.objectContaining({ kind: 'item', via: 'drop' }) },
    ]);
    const e2 = lore('sure');
    expect(announce(s1, reduce(s1, e2), e2)).toEqual([]);
    const e3 = answer('used');
    const s3 = reduce(s1, e3);
    expect(announce(s1, s3, e3)).toEqual([
      { type: 'accumuloUsed', payload: { turns: 11, exact: true } },
    ]);
    const e4 = answer('idle', { count: 19, max: 19 });
    const s4 = reduce(s3, e4);
    expect(announce(s3, s4, e4)).toEqual([
      { type: 'accumuloReady', payload: { count: 19, max: 19, via: 'reading' } },
      { type: 'accumuloDrift', payload: { kind: 'count', counted: 0, said: 19, max: 19 } },
    ]);
  });

  it('refuses an answer or a turn it cannot read, and leaves the rest of the state alone', () => {
    const s = known(5);
    const bad = { type: 'loregame.accumulo', t: T, result: 'maybe' } as unknown as BusEvent;
    expect(reduce(s, bad)).toBe(s);
    const noMax = {
      type: 'loregame.accumulo',
      t: T,
      result: 'short',
      count: 4,
    } as unknown as BusEvent;
    expect(reduce(s, noMax)).toBe(s);
    expect(reduce(s, { type: 'loregame.turn', t: T, outcome: 'x' } as unknown as BusEvent)).toBe(s);
    // It touches no other section.
    const before = run(initialState(), gain('un sasso'));
    const after = run(before, answer('used'));
    expect(after.inventory).toBe(before.inventory);
    expect(after.bans).toBe(before.bans);
  });
});

describe('the players', () => {
  const MIN = 60_000;
  const PLACE = { name: 'Il Bosco Inventato', code: 'B1' };
  const played = (player: string, outcome: Record<string, unknown>, t: number): BusEvent =>
    ({
      type: 'loregame.playerTurn',
      t,
      chat: '-1001',
      player,
      owner: false,
      outcome: { bot: 'LoreGameBot', ...outcome },
    }) as unknown as BusEvent;
  const turnOf = (player: string, t: number, extra: Record<string, unknown> = {}) =>
    played(
      player,
      { kind: 'gain', item: 'un sasso', rarity: 'B1', tags: [], place: PLACE, ...extra },
      t
    );
  const soon = (player: string, t: number, retryMs: number) =>
    played(player, { kind: 'nothing', reason: 'cooldown', retryMs }, t);
  const asked = (player: string, t: number, reply: Record<string, unknown>): BusEvent =>
    ({
      type: 'loregame.playerAccumulo',
      t,
      chat: '-1001',
      player,
      owner: false,
      ...reply,
    }) as unknown as BusEvent;
  const run = (...events: BusEvent[]): LoreState => events.reduce(reduce, initialState());

  it('keeps each player’s turns, rest, name and level in the game, apart from the owner’s inventory', () => {
    const fight = {
      player: { name: 'Bobby', level: 5 },
      enemy: { name: 'un orso', level: 4 },
      result: 'won',
    };
    const s = run(
      turnOf('bob', T, { fight }),
      turnOf('bob', T + 16 * MIN),
      levelUp(6, [], { t: T + 16 * MIN, player: 'bob' }),
      played('carol', { kind: 'nothing', reason: 'defeated', place: PLACE }, T + MIN)
    );
    expect(playerOf(s, 'bob')).toMatchObject({
      game: { name: 'Bobby', level: 6 },
      turns: 2,
      unseen: 0,
      last_turn: new Date(T + 16 * MIN).toISOString(),
      rest_until: new Date(T + 31 * MIN).toISOString(),
    });
    // A fight lost: 30 minutes.
    expect(playerOf(s, 'carol')?.rest_until).toBe(new Date(T + 31 * MIN).toISOString());
    expect(playerOf(s, 'dave')).toBeNull();
    // Their drops are not the owner's.
    expect(s.inventory.items).toEqual({});
  });

  it('tells a turn played where the account does not read, by a "too soon" to a rested player', () => {
    // Seen at T, rested at T+15; at T+40 the bot says too soon: a turn at about T+30 we missed.
    const s = run(turnOf('bob', T), soon('bob', T + 40 * MIN, 5 * MIN));
    expect(playerOf(s, 'bob')).toMatchObject({
      turns: 1,
      unseen: 1,
      rest_until: new Date(T + 45 * MIN).toISOString(),
      accumulo: { count: 2, exact: false },
    });
    // A "too soon" within the rest we predicted tells of nothing missed.
    const within = run(turnOf('bob', T), soon('bob', T + 5 * MIN, 10 * MIN));
    expect(playerOf(within, 'bob')).toMatchObject({ unseen: 0, accumulo: { count: 1 } });
    // Nor does one for a player never seen to play: nothing to compare.
    expect(playerOf(run(soon('bob', T, 5 * MIN)), 'bob')).toMatchObject({ unseen: 0, turns: 0 });
  });

  it('keeps each player’s accumulo with the owner’s rules: the bot’s counter, its line, a use', () => {
    const lit = { accumulo: { ready: true, sure: true } };
    const s = run(
      asked('bob', T, { result: 'short', count: 18, max: 20 }),
      turnOf('bob', T + MIN),
      turnOf('bob', T + 17 * MIN, lit)
    );
    expect(playerOf(s, 'bob')?.accumulo).toMatchObject({
      count: 20,
      exact: true,
      ready: true,
      drift: [],
    });
    const used = reduce(s, asked('bob', T + 18 * MIN, { result: 'used' }));
    expect(playerOf(used, 'bob')?.accumulo).toMatchObject({ count: 0, ready: false });
    // The owner's own accumulo is not theirs.
    expect(used.accumulo).toEqual(initialState().accumulo);
    // An answer it cannot read changes nothing, and a nameless one is no one's.
    expect(reduce(used, asked('bob', T, { result: 'maybe' }))).toBe(used);
    expect(reduce(used, asked('', T, { result: 'used' }))).toBe(used);
  });

  it('tells a use of the accumulo unseen by a turn before the rest is over, only when it was full', () => {
    const lit = { accumulo: { ready: true, sure: true } };
    // Full by the bot's line at T; the next turn 5 minutes later, not 15: it was used in private.
    const used = run(turnOf('bob', T, lit), turnOf('bob', T + 5 * MIN));
    expect(playerOf(used, 'bob')).toMatchObject({
      unseen_uses: 1,
      accumulo: {
        count: 1,
        exact: true,
        ready: false,
        used_at: new Date(T + 5 * MIN).toISOString(),
      },
    });
    // Not full: the rest was ended otherwise (an item); the count is not touched.
    const other = run(
      asked('bob', T - MIN, { result: 'short', count: 3, max: 20 }),
      turnOf('bob', T),
      turnOf('bob', T + 5 * MIN)
    );
    expect(playerOf(other, 'bob')).toMatchObject({
      unseen_uses: 0,
      accumulo: { count: 5, exact: true },
    });
    // A use the account heard explains it already.
    const heard = run(
      turnOf('bob', T, lit),
      asked('bob', T + MIN, { result: 'used' }),
      turnOf('bob', T + 2 * MIN)
    );
    expect(playerOf(heard, 'bob')).toMatchObject({ unseen_uses: 0, accumulo: { count: 1 } });
  });

  it('takes a turn within a minute of the last for a double turn the bot gave, not a use', () => {
    const lit = { accumulo: { ready: true, sure: true } };
    const cmd = (e: BusEvent, command: string): BusEvent => ({ ...e, command }) as BusEvent;
    // Full, then /avventura and a /lore 20 seconds later: both turns, the accumulo untouched.
    const s = run(
      cmd(turnOf('bob', T, lit), '/avventura'),
      cmd(turnOf('bob', T + 20_000), '/lore')
    );
    expect(playerOf(s, 'bob')).toMatchObject({
      double_turns: 1,
      unseen_uses: 0,
      last_command: '/lore',
      turns: 2,
      rest_until: new Date(T + 20_000 + 15 * MIN).toISOString(),
    });
    // A use the account heard explains a quick turn first.
    const used = run(
      turnOf('bob', T, lit),
      asked('bob', T + 10_000, { result: 'used' }),
      turnOf('bob', T + 30_000)
    );
    expect(playerOf(used, 'bob')).toMatchObject({ double_turns: 0, accumulo: { count: 1 } });
  });

  it('charges no accumulo below level 4, as a fight or a level-up says, and from it again', () => {
    const at = (level: number) => ({
      fight: {
        player: { name: 'Bobby', level },
        enemy: { name: 'un orso', level: 2 },
        result: 'won',
      },
    });
    const low = run(
      turnOf('bob', T, at(3)),
      turnOf('bob', T + 16 * MIN),
      turnOf('bob', T + 32 * MIN)
    );
    expect(playerOf(low, 'bob')?.accumulo).toMatchObject({ locked: 4, count: 0, exact: true });
    // The level-up to 4: that turn charges nothing, the next does.
    const up = run(
      turnOf('bob', T, at(3)),
      turnOf('bob', T + 16 * MIN),
      levelUp(4, [], { t: T + 16 * MIN, player: 'bob' }),
      turnOf('bob', T + 32 * MIN)
    );
    expect(playerOf(up, 'bob')?.accumulo).toMatchObject({ locked: null, count: 1 });
    // Seen at level 4 or more after a lock without the level-up: open again, a floor.
    const later = run(turnOf('bob', T, at(3)), turnOf('bob', T + 16 * MIN, at(5)));
    expect(playerOf(later, 'bob')?.accumulo).toMatchObject({
      locked: null,
      exact: false,
      count: 1,
    });
  });

  it('counts the XP seen, and records with each level-up how much was seen since the last', () => {
    const won = (learned?: number) => ({
      fight: {
        player: { name: 'Bobby', level: 3 },
        enemy: { name: 'un orso', level: 2 },
        result: 'won',
        ...(learned === undefined ? {} : { learned }),
      },
    });
    const trained = (t: number, learned: number, extra = 0): BusEvent =>
      ({
        type: 'loregame.training',
        t,
        chat: '-1001',
        player: 'bob',
        owner: false,
        result: 'trained',
        gym: null,
        learned,
        extra,
      }) as unknown as BusEvent;
    const s = run(
      // Before any level-up seen: a total, and nothing since a level-up.
      turnOf('bob', T, won(4)),
      levelUp(4, [], { t: T, player: 'bob' }),
      // Then a win, a win that taught nothing, a fight lost, a training with its extra.
      turnOf('bob', T + 16 * MIN, won(5)),
      turnOf('bob', T + 32 * MIN, won()),
      turnOf('bob', T + 48 * MIN, { fight: { ...won(9).fight, result: 'lost' } }),
      trained(T + 50 * MIN, 15, 2),
      levelUp(5, [], { t: T + 50 * MIN, player: 'bob' })
    );
    // Each turn 1, a win's "+N" besides, a loss 2 less; a training its "+N", not its extra.
    expect(playerOf(s, 'bob')?.xp).toEqual({
      seen: 5 + 6 + 1 - 1 + 15,
      since_level: 0,
      level_ups: [
        { level: 4, at: new Date(T).toISOString(), xp: null },
        { level: 5, at: new Date(T + 50 * MIN).toISOString(), xp: 6 + 1 - 1 + 15 },
      ],
    });
    expect(playerOf(s, 'bob')?.game.level).toBe(5);
  });

  it('moves the stats a profile seeds by each command read since, and says what no longer holds', () => {
    const profile = (t: number, o: Record<string, unknown> = {}): BusEvent =>
      ({
        type: 'loregame.profile',
        t,
        chat: '-1001',
        player: 'bob',
        owner: false,
        company: null,
        level: 4,
        xp: 500,
        progress: null,
        alignment: 'Bene',
        episode: 100,
        recipes: 0,
        coins: 50,
        obsession: null,
        equipment: { armour: null, amulet: null, weapon: null },
        skills: { Ricercato: 1 },
        effects: [{ name: 'Neutralizzato', leftMs: 30 * MIN }],
        titles: [],
        location: { name: 'Altrove', code: 'M1' },
        unread: [],
        ...o,
      }) as unknown as BusEvent;
    const fight = (result: string, learned?: number) => ({
      fight: {
        player: { name: 'Bobby', level: 4 },
        enemy: { name: 'un orso', level: 2 },
        result,
        ...(learned === undefined ? {} : { learned }),
      },
    });
    const trained: BusEvent = {
      type: 'loregame.training',
      t: T + 70 * MIN,
      chat: '-1001',
      player: 'bob',
      owner: false,
      result: 'trained',
      gym: null,
      learned: 15,
      extra: 2,
    } as unknown as BusEvent;
    const stats = (...events: BusEvent[]) => playerOf(run(...events), 'bob')?.stats ?? {};
    const known = profile(T);
    // Before a profile, nothing to move but where they are, and their faction from its ladder.
    expect(stats(turnOf('bob', T))).toEqual({
      location: {
        value: { name: 'Il Bosco Inventato', code: 'B1' },
        exact: true,
        as_of: new Date(T).toISOString(),
      },
      alignment: { value: 'Bene', exact: false, as_of: new Date(T).toISOString() },
    });
    const on = (code: string) => turnOf('bob', T + 5 * MIN, { place: { name: 'Altrove', code } });
    // A neutral place tells no faction; the other ladder's place, the other's.
    expect(stats(on('N1'))).not.toHaveProperty('alignment');
    expect(stats(on('M3'))['alignment']).toMatchObject({ value: 'Male', exact: false });
    // A profile's word is not replaced by a ladder's guess.
    expect(stats(known, on('N1'), on('B2'))['alignment']).toMatchObject({ exact: true });
    // A turn 1, a win 1 and its "+N", a loss 1 less, a training its "+N" and not its extra; an
    // episode each turn; the place of the last.
    const moved = stats(
      known,
      turnOf('bob', T + MIN),
      turnOf('bob', T + 20 * MIN, fight('won', 5)),
      turnOf('bob', T + 40 * MIN, fight('lost')),
      trained
    );
    expect(moved['xp']).toEqual({
      value: 500 + 1 + 6 - 1 + 15,
      exact: true,
      as_of: new Date(T + 70 * MIN).toISOString(),
    });
    expect(moved['episode']).toMatchObject({ value: 103, exact: true });
    expect(moved['location']).toMatchObject({
      value: { name: 'Il Bosco Inventato', code: 'B1' },
      exact: true,
    });
    // Untouched by any command read: as the profile said, exact.
    expect(moved['skills']).toEqual({
      value: { Ricercato: 1 },
      exact: true,
      as_of: new Date(T).toISOString(),
    });
    // A draw: not known to give the same.
    expect(stats(known, turnOf('bob', T + MIN, fight('draw')))['xp']).toMatchObject({
      value: 501,
      exact: false,
    });
    // A turn unseen, told by a "too soon" when we held them rested: one more episode at least.
    const unseen = stats(known, turnOf('bob', T + MIN), soon('bob', T + 40 * MIN, 5 * MIN));
    expect(unseen['xp']).toMatchObject({ value: 501, exact: false });
    expect(unseen['episode']).toMatchObject({ value: 102, exact: false });
    // A level-up: the bot's level, its coins; XP short of its threshold raised to it, not exact.
    const up = stats(known, levelUp(5, [], { t: T + MIN, player: 'bob' }));
    expect(up['level']).toMatchObject({ value: 5, exact: true });
    expect(up['coins']).toMatchObject({ value: 90, exact: true });
    expect(up['xp']).toMatchObject({ value: 848, exact: false });
    // XP that makes the next level makes the level, before its level-up is read.
    expect(stats(profile(T, { xp: 847 }), turnOf('bob', T + MIN))['level']).toMatchObject({
      value: 5,
    });
  });

  it('tells each stat held exactly that the next profile says otherwise, then follows it', () => {
    const at = (t: number, o: Record<string, unknown> = {}): BusEvent =>
      ({
        type: 'loregame.profile',
        t,
        chat: '-1001',
        player: 'bob',
        owner: false,
        company: null,
        level: 4,
        xp: 500,
        progress: null,
        alignment: 'Bene',
        episode: 100,
        recipes: 0,
        coins: 50,
        obsession: null,
        equipment: { armour: null, amulet: null, weapon: null },
        skills: {},
        effects: [{ name: 'Neutralizzato', leftMs: 30 * MIN }],
        titles: [],
        location: { name: 'Il Bosco Inventato', code: 'B1' },
        unread: [],
        ...o,
      }) as unknown as BusEvent;
    // Two turns seen; the next profile: 3 episodes more (a turn unseen), coins spent, a weapon
    // equipped; the effect ended as it said.
    const s = run(
      at(T),
      turnOf('bob', T + MIN),
      turnOf('bob', T + 20 * MIN),
      at(T + HOUR, {
        xp: 503,
        episode: 103,
        coins: 10,
        effects: [],
        equipment: { armour: null, amulet: null, weapon: { item: 'una spatola', level: null } },
      })
    );
    const bob = playerOf(s, 'bob');
    expect(bob?.stats_drift.map((d) => d.stat)).toEqual(['xp', 'episode', 'coins', 'equipment']);
    expect(bob?.stats_drift[0]).toEqual({
      stat: 'xp',
      expected: 502,
      said: 503,
      at: new Date(T + HOUR).toISOString(),
    });
    // Seeded again from it, exact.
    expect(bob?.stats['episode']).toMatchObject({ value: 103, exact: true });
    // A stat no longer held exactly is not a mismatch; nor an effect still running, nor one ended.
    const quiet = run(at(T), soon('bob', T + MIN, MIN), at(T + 10 * MIN));
    expect(playerOf(quiet, 'bob')?.stats_drift).toEqual([]);
  });

  it('keeps a player named like an object’s own property', () => {
    const s = run(turnOf('__proto__', T), turnOf('constructor', T));
    expect(Object.keys(s.players)).toEqual(['__proto__', 'constructor']);
    expect(playerOf(s, '__proto__')?.turns).toBe(1);
    expect(playerOf(s, 'toString')).toBeNull();
  });
});

describe('a purchase at the shop (§5.12)', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const bought = (o: { player: string; owner: boolean }): BusEvent =>
    ({
      type: 'loregame.purchase',
      t: T,
      chat: '-1001',
      ...o,
      item: 'una pigna',
      rarity: 'B1',
      tags: [],
      price: 200,
      qty: 1,
    }) as unknown as BusEvent;

  it('puts the item in the buyer’s inventory, the owner’s or a player’s, and in the catalogue', () => {
    const s = [bought({ player: 'bob', owner: false })].reduce(reduce, initialState());
    expect(playerOf(s, 'bob')?.inventory.items['una pigna']).toMatchObject({
      qty: 1,
      via: 'purchase',
    });
    expect(s.catalogue['una pigna']).toMatchObject({ rarity: 'B1', via: 'shop' });
    // The owner's, once their name is known; nothing of a player unnamed.
    const owner = {
      ...initialState(),
      owner: { as_of: null, player: { username: 'alice' }, flow: null },
    };
    const mine = reduce(owner, bought({ player: 'alice', owner: true }));
    expect(mine.inventory.items['una pigna']).toMatchObject({ qty: 1, via: 'purchase' });
    expect(reduce(initialState(), bought({ player: '', owner: false })).players).toEqual({});
    // The owner unnamed yet: their inventory has it, no player's coins move.
    expect(reduce(initialState(), bought({ player: '', owner: true })).players).toEqual({});
  });
});

describe('the generators and the moving box (§5.13)', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const at = new Date(T).toISOString();
  const ev = (type: string, payload: Record<string, unknown>): BusEvent =>
    ({ type: `loregame.${type}`, t: T, chat: '-1001', ...payload }) as unknown as BusEvent;
  const buy = (player: string, item: string): BusEvent =>
    ev('purchase', { player, owner: false, item, rarity: 'X', tags: [], price: 0, qty: 1 });
  const made = (player: string, payload: Record<string, unknown>): BusEvent =>
    ev('generated', {
      player,
      owner: false,
      name: null,
      code: null,
      gained: null,
      reward: 0,
      cost: 0,
      removed: null,
      ...payload,
    });
  /** `name` standing at `code`, of `faction`, with `coins`. */
  const placed = (s: LoreState, name: string, code: string, faction: string): LoreState => {
    const p = playerOf(s, name);
    if (p === null) throw new Error(name);
    const stats = {
      ...p.stats,
      location: { value: { name: 'Il Posto', code }, exact: true, as_of: at },
      alignment: { value: faction, exact: true, as_of: at },
      coins: { value: 1000, exact: true, as_of: at },
    };
    return { ...s, players: { ...s.players, [name]: { ...p, stats } } };
  };

  it('uses up the generator, moves the coins, records a guardian where its player stands', () => {
    let s = [
      buy('bob', 'un generatore di guardiani'),
      buy('bob', 'un generatore di oggetti'),
    ].reduce(reduce, initialState());
    s = placed(s, 'bob', 'B3', 'Bene');
    s = reduce(s, made('bob', { kind: 'guardian', name: 'Gino', code: 'L1', reward: 300 }));
    const bob = playerOf(s, 'bob');
    expect(bob?.inventory.items['un generatore di guardiani']).toMatchObject({ qty: 0 });
    expect(bob?.stats['coins']).toMatchObject({ value: 1300, exact: true });
    expect(s.guardians['B3']).toBe(true);
    // An item made is in the inventory and the catalogue; its equipment's cost paid.
    s = reduce(s, made('bob', { kind: 'item', name: 'una pigna', code: 'B2' }));
    expect(s.catalogue['una pigna']).toMatchObject({ rarity: 'B2', via: 'generated' });
    expect(playerOf(s, 'bob')?.inventory.items['un generatore di oggetti']).toMatchObject({
      qty: 0,
    });
    const gained = { item: 'un mestolo', rarity: 'M4', tags: [], level: null };
    s = reduce(s, made('bob', { kind: 'equipment', name: 'un mestolo', gained, cost: 500 }));
    expect(playerOf(s, 'bob')?.inventory.items['un mestolo']).toMatchObject({
      qty: 1,
      via: 'generated',
    });
    expect(playerOf(s, 'bob')?.stats['coins']).toMatchObject({ value: 800 });
  });

  it('removes a faction’s season generators when a season is made', () => {
    let s = [
      buy('bob', 'un generatore di stagioni'),
      buy('carol', 'un generatore di stagioni'),
      buy('dave', 'un generatore di stagioni'),
      buy('dave', 'un generatore di stagioni'),
    ].reduce(reduce, initialState());
    s = placed(placed(placed(s, 'bob', 'B1', 'Bene'), 'carol', 'M1', 'Male'), 'dave', 'B2', 'Bene');
    s = reduce(s, made('bob', { kind: 'season', name: 'Fango', code: 'B4', removed: 'Bene' }));
    const qty = (p: string) => playerOf(s, p)?.inventory.items['un generatore di stagioni']?.qty;
    expect([qty('bob'), qty('carol'), qty('dave')]).toEqual([0, 1, 0]);
  });

  it('uses up the moving box, what it held gained; nothing of a player unnamed', () => {
    let s = reduce(initialState(), buy('bob', 'uno scatolone da trasloco 📦'));
    s = reduce(
      s,
      ev('used', {
        player: 'bob',
        owner: false,
        item: 'uno scatolone da trasloco 📦',
        found: [{ item: 'un sasso', rarity: 'B1', tags: [], level: null }],
      })
    );
    expect(playerOf(s, 'bob')?.inventory.items).toMatchObject({
      'uno scatolone da trasloco 📦': { qty: 0 },
      'un sasso': { qty: 1, via: 'used' },
    });
    expect(s.catalogue['un sasso']).toMatchObject({ via: 'drop' });
    // A player who held none: theirs from now on, nothing to take.
    const carol = reduce(initialState(), made('carol', { kind: 'story', code: 'B1', reward: 0 }));
    expect(playerOf(carol, 'carol')).not.toBeNull();
    expect(reduce(initialState(), made('', { kind: 'story' })).players).toEqual({});
  });
});

describe('the recipes (§5.14)', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const at = (min: number) => new Date(T + min * 60_000).toISOString();
  const ev = (type: string, min: number, payload: Record<string, unknown>): BusEvent =>
    ({
      type: `loregame.${type}`,
      t: T + min * 60_000,
      chat: '-1001',
      player: 'bob',
      owner: false,
      ...payload,
    }) as unknown as BusEvent;
  const item = (name: string, qty: number, rarity = 'B1') => ({
    item: name,
    qty,
    rarity,
    tags: [],
    level: null,
  });
  const listed = (min: number, lacking: number | null) =>
    ev('recipes', min, {
      recipes: [
        { name: 'La zuppa', level: 2, lacking, starred: lacking === null },
        { name: 'La zuppa fredda', level: 1, lacking: 3, starred: false },
      ],
    });
  const needs = (min: number) =>
    ev('recipe', min, {
      name: 'La zuppa',
      lacking: [item('una rapa', 1)],
      held: [item('una pentola', 3)],
    });
  const made = (min: number) =>
    ev('recipeMade', min, {
      used: [item('una pentola', 1), item('una rapa', 1)],
      made: item('il brodo', 1, 'L1'),
    });
  const buy = (name: string, min: number) =>
    ev('purchase', min, { item: name, rarity: 'B1', tags: [], price: 0, qty: 1 });

  it('keeps the game’s recipes and a player’s, from their list and answers', () => {
    let s = [buy('una rapa', 0), listed(1, 2)].reduce(reduce, initialState());
    expect(s.recipes['La zuppa']).toEqual({
      level: 2,
      ingredients: [],
      made: null,
      as_of: at(1),
    });
    expect(playerOf(s, 'bob')?.recipes['La zuppa']).toEqual({
      level: 2,
      lacking: 2,
      items: null,
      starred: false,
      as_of: at(1),
    });
    s = reduce(s, needs(2));
    expect(s.recipes['La zuppa']?.ingredients).toEqual([
      { item: 'una rapa', rarity: 'B1', tags: [] },
      { item: 'una pentola', rarity: 'B1', tags: [] },
    ]);
    expect(playerOf(s, 'bob')?.recipes['La zuppa']).toMatchObject({
      level: 2,
      lacking: 1,
      items: ['una rapa'],
    });
    // Its answer is evidence: the pentola held, exactly 3; the rapa, none.
    expect(playerOf(s, 'bob')?.inventory.items).toMatchObject({
      'una pentola': { qty: 3, exact: true, via: 'listing' },
      'una rapa': { qty: 0, exact: true, via: 'purchase' },
    });
    expect(s.catalogue['una pentola']).toMatchObject({ via: 'recipe' });
    // The next list: the items lacking kept while as many lack; its [*] marked.
    s = reduce(s, listed(3, 1));
    expect(playerOf(s, 'bob')?.recipes['La zuppa']).toMatchObject({ items: ['una rapa'] });
    s = reduce(s, listed(4, null));
    expect(playerOf(s, 'bob')?.recipes['La zuppa']).toMatchObject({
      lacking: null,
      items: null,
      starred: true,
    });
  });

  it('takes a recipe made out of the inventory, and knows which it was', () => {
    let s = [buy('una pentola', 0), listed(1, 2), needs(2)].reduce(reduce, initialState());
    const bob = playerOf(s, 'bob');
    if (bob === null) throw new Error('bob');
    s = {
      ...s,
      players: {
        ...s.players,
        bob: { ...bob, stats: { recipes: { value: 3, exact: true, as_of: at(2) } } },
      },
    };
    s = reduce(s, made(5));
    expect(playerOf(s, 'bob')?.inventory.items).toMatchObject({
      'una pentola': { qty: 2, exact: true },
      'il brodo': { qty: 1, via: 'recipe' },
    });
    expect(playerOf(s, 'bob')?.stats['recipes']).toMatchObject({ value: 4, exact: true });
    expect(s.recipes['La zuppa']).toEqual({
      level: 2,
      ingredients: [
        { item: 'una pentola', rarity: 'B1', tags: [] },
        { item: 'una rapa', rarity: 'B1', tags: [] },
      ],
      made: { item: 'il brodo', rarity: 'L1', tags: [] },
      as_of: at(5),
    });
    expect(playerOf(s, 'bob')?.recipes['La zuppa']).toMatchObject({ lacking: null, items: null });
    expect(s.catalogue['il brodo']).toMatchObject({ via: 'recipe' });
    // Made again, known now by what it gives.
    expect(recipeMadeOf(s, [{ item: 'altro' }], { item: 'il brodo' })).toBe('La zuppa');
    expect(recipeMadeOf(s, [{ item: 'altro' }], { item: 'altro' })).toBeUndefined();
  });

  it('answers a recipe by a part of its name, with a player’s own', () => {
    const s = [listed(1, 2), needs(2)].reduce(reduce, initialState());
    expect(recipeOf(s, 'zuppa', 'bob')).toBeNull();
    expect(recipeOf(s, 'La zuppa', 'bob')).toMatchObject({
      name: 'La zuppa',
      level: 2,
      player: { lacking: 1 },
    });
    expect(recipeOf(s, 'FREDDA', 'bob')).toMatchObject({ name: 'La zuppa fredda' });
    expect(recipeOf(s, 'fredda')).toMatchObject({ player: null });
    expect(recipeOf(s, 'calda')).toBeNull();
    const bare = { description: null, described: null, gives: null };
    expect(recipesOf(s, undefined)).toEqual({
      'La zuppa': { ...s.recipes['La zuppa'], ...bare },
      'La zuppa fredda': { ...s.recipes['La zuppa fredda'], ...bare },
    });
    // Worked out once per state.
    expect(recipesOf(s, undefined)).toBe(recipesOf(s, undefined));
  });

  it('tells each recipe’s one description: its creation’s text, else its first craft’s story', () => {
    const recipe = { level: 1, ingredients: [], made: null, as_of: at(0) };
    const created = (name: string, text: string | null, min: number) => ({
      kind: 'recipe' as const,
      name,
      code: '1',
      text,
      gives: 'un piatto',
      at: at(min),
      chat: '-1001',
      message: String(min),
      source: 'live' as const,
      author: { player: { username: 'bob' }, via: 'seen' as const },
      history: [],
    });
    const crafted = (recipe: string | null, item: string, story: string | null) => ({
      at: at(9),
      by: { username: 'carol' },
      chat: '-1001',
      message: '9',
      place: null,
      recipe,
      item,
      rarity: 'L1',
      story,
    });
    const s: LoreState = {
      ...initialState(),
      recipes: {
        'Il pane': recipe,
        'La torta': recipe,
        'Il sugo': recipe,
        'La crema': recipe,
        'Il tè': recipe,
        ['__proto__']: recipe,
      } as LoreState['recipes'],
      creations: {
        '-1001/1': created('Il pane', 'Si impasta e si inforna.', 1),
        '-1001/2': created('La torta', 'Si mescola tutto.', 2),
        '-1001/3': created('La crema', '  ', 3),
        '-1001/4': created('Il brodo', 'Si fa bollire.', 4),
        // Another of the same name, later: the earliest tells it.
        '-1001/5': created('Il pane', 'Un altro testo.', 5),
        // Known by its creation alone, earlier than the brodo: listed before it.
        '-1001/0': created('Lo stufato', 'Si cuoce piano.', 0),
        // Its author amended, its outcome not seen: known, with no description.
        'recipe:Il riso': { ...created('Il riso', null, 7), chat: null, message: null },
        // Not a recipe: no description of one.
        'story:Il tè': { ...created('Il tè', 'Una storia.', 6), kind: 'story', name: null },
      },
      discoveries: {
        items: {},
        recipes: {
          'Il pane': crafted('Il pane', 'il pane', ' Si impasta e si inforna. '),
          'La torta': crafted('La torta', 'la torta', 'Si mescola tutto, piano.'),
          'Il sugo': crafted('Il sugo', 'il sugo', 'Si gira il mestolo.'),
          'La crema': crafted('La crema', 'la crema', ''),
          // A craft whose recipe is not known, kept by its item's name: no recipe's description.
          'Il tè': crafted(null, 'Il tè', 'Si versa.'),
        },
      },
    };
    const all = recipesOf(s, undefined);
    expect(Object.keys(all)).toEqual([
      'Il pane',
      'La torta',
      'Il sugo',
      'La crema',
      'Il tè',
      '__proto__',
      'Lo stufato',
      'Il brodo',
      'Il riso',
    ]);
    expect(all['Il riso']).toMatchObject({ as_of: at(7), description: null, described: null });
    expect(all['Il pane']).toMatchObject({
      level: 1,
      description: 'Si impasta e si inforna.',
      described: 'both',
    });
    expect(all['La torta']).toMatchObject({
      description: 'Si mescola tutto.',
      described: 'mismatch',
    });
    expect(all['Il sugo']).toMatchObject({
      description: 'Si gira il mestolo.',
      described: 'discovery',
    });
    expect(all['La crema']).toMatchObject({ description: null, described: null });
    expect(all['Il tè']).toMatchObject({ description: null, described: null });
    expect(Object.hasOwn(all, '__proto__')).toBe(true);
    expect(all['Il brodo']).toEqual({
      level: null,
      ingredients: [],
      made: null,
      as_of: at(4),
      gives: { item: 'un piatto', rarity: '1' },
      description: 'Si fa bollire.',
      described: 'creation',
    });
    // One by name, known by its creation alone too.
    expect(recipeOf(s, 'stufato')).toMatchObject({
      name: 'Lo stufato',
      description: 'Si cuoce piano.',
      described: 'creation',
      player: null,
    });
    // The state itself keeps both copies, unchanged.
    expect(s.recipes['Il pane']).toEqual(recipe);
  });

  it('leaves what it cannot tell: an unknown recipe made, an event it cannot read', () => {
    let s = [buy('una pentola', 0), needs(1)].reduce(reduce, initialState());
    // Never listed: no level; an item held with its range, the rapa never held.
    expect(s.recipes['La zuppa']?.level).toBeNull();
    s = reduce(
      s,
      ev('recipe', 2, {
        name: 'La zuppa',
        lacking: [item('una rapa', 1)],
        held: [{ ...item('una pentola', 3), level: { low: 1, high: 2 } }],
      })
    );
    expect(playerOf(s, 'bob')?.inventory.items['una pentola']).toMatchObject({
      qty: 3,
      level: { low: 1, high: 2 },
      via: 'purchase',
    });
    // The same again changes nothing of the inventory.
    const again = reduce(s, needs(3));
    expect(playerOf(again, 'bob')?.inventory.items['una pentola']).toMatchObject({
      level: { low: 1, high: 2 },
    });
    // A recipe made that no recipe known takes: its items move, no recipe is told.
    const other = reduce(
      again,
      ev('recipeMade', 4, { used: [item('una pentola', 1)], made: item('altro', 1, 'L1') })
    );
    expect(other.recipes).toEqual(again.recipes);
    expect(playerOf(other, 'bob')?.recipes).toEqual(playerOf(again, 'bob')?.recipes);
    expect(playerOf(other, 'bob')?.inventory.items['una pentola']?.qty).toBe(2);
    // Events it cannot read, or of no one: nothing.
    for (const type of ['recipes', 'recipe', 'recipeMade'])
      expect(reduce(again, ev(type, 5, { recipes: 1, lacking: 1, used: 1 }))).toBe(again);
    expect(recipeOf(again, 'La zuppa', 'carol')).toMatchObject({ player: null });
    expect(recipeOf(again, 'La zuppa', 'bob')).toMatchObject({ player: { lacking: 1 } });
  });

  it('reads a recipe of the owner’s, or of no one known', () => {
    const owner = {
      ...initialState(),
      owner: { as_of: null, player: { username: 'alice' }, flow: null },
    };
    const mine = reduce(owner, { ...listed(1, 2), player: 'alice', owner: true } as BusEvent);
    expect(Object.keys(mine.recipes)).toEqual(['La zuppa', 'La zuppa fredda']);
    // The owner unnamed: the game's recipes alone; a player unnamed, nothing.
    const unnamed = reduce(initialState(), { ...made(1), player: 'x', owner: true } as BusEvent);
    expect(unnamed.players).toEqual({});
    const none = reduce(initialState(), { ...needs(1), player: '' } as BusEvent);
    expect([none.players, none.recipes]).toEqual([{}, {}]);
  });
});

describe('the owner’s readiness, with what the state knows besides (MegaBotTron1999’s D141)', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const MIN = 60_000;
  const at = (type: string, t: number, payload: Record<string, unknown>): BusEvent => ({
    type: `loregame.${type}`,
    t,
    instance: 'loregame',
    ...payload,
  });
  const ready = (r: ReturnType<typeof LORE_READINESS.initial>, t = T) => LORE_READINESS.ready(r, t);
  /** The turn resting 15 minutes, the accumulo full: as after a turn with the bot's line. */
  const rested = LORE_READINESS.reduce(
    LORE_READINESS.initial(),
    at('turn', T, {
      outcome: { kind: 'gain', bot: 'LoreGameBot' },
      retryAt: T + 15 * MIN,
      unlocks: ['/accumulo'],
    })
  );

  it('holds every command while the owner is banned, until the ban ends or the bot serves them', () => {
    const banned = foldReadiness(
      rested,
      at('ban', T, { player: 'alice', owner: true, until: T + 60 * MIN })
    );
    for (const r of Object.values(ready(banned)))
      expect(r).toMatchObject({ ready: false, until: T + 60 * MIN, why: 'the owner is banned' });
    expect(ready(banned, T + 60 * MIN)['/lore']).toMatchObject({ ready: true });
    // Another player's ban is not the owner's; one with no end holds until it is lifted.
    expect(
      foldReadiness(rested, at('ban', T, { player: 'bob', owner: false, until: T + MIN }))
    ).toBe(rested);
    const open = foldReadiness(rested, at('ban', T, { player: 'alice', owner: true }));
    expect(ready(open, T + 99 * 60 * MIN)['/lore']).toEqual({
      ready: false,
      why: 'the owner is banned',
    });
    const lifted = foldReadiness(open, at('unban', T + MIN, { player: 'alice', owner: true }));
    expect(ready(lifted, T + 16 * MIN)['/lore']).toMatchObject({ ready: true });
  });

  it('takes the owner’s /accumulo answered anywhere: a use, a no, the level gate', () => {
    // A use: the unlock spent, the turn's rest ended.
    const used = foldReadiness(rested, at('accumulo', T + MIN, { result: 'used' }));
    expect(ready(used, T + MIN)['/lore']).toMatchObject({ ready: true, since: T + MIN });
    expect(ready(used, T + MIN)['/accumulo']).toMatchObject({ why: 'waits for an unlock' });
    // "Already ready": nothing spent.
    expect(foldReadiness(rested, at('accumulo', T, { result: 'idle' }))).toBe(rested);
    // Not yet: its unlock withdrawn, until the bot's next line.
    const short = foldReadiness(rested, at('accumulo', T, { result: 'short', count: 3, max: 20 }));
    expect(ready(short)['/accumulo']).toMatchObject({ ready: false, why: 'waits for an unlock' });
    // Under the level: withdrawn the same, for no time.
    const locked = foldReadiness(rested, at('accumulo', T, { result: 'locked', level: 10 }));
    expect(ready(locked, T + 99 * 60 * MIN)['/accumulo']).toMatchObject({
      ready: false,
      why: 'waits for an unlock',
    });
    expect(locked.holds).toEqual({});
    // Any other event of the parser's is the shell's to reduce.
    expect(foldReadiness(rested, at('turn', T, {}))).toBe(rested);
  });

  it('holds /accumulo for no time: the turns it lacks, then the bot’s line, say when', () => {
    // Asked, 12 turns short: the parser's reading holds it for no time, the fold withdraws it.
    const reading = accumuloReading({ result: 'short', count: 8, max: 20 });
    expect(reading).not.toHaveProperty('restMs');
    expect(accumuloReading({ result: 'locked', level: 4 })).not.toHaveProperty('restMs');
    const asked = foldReadiness(
      LORE_READINESS.reduce(
        rested,
        at('answer', T, {
          command: '/accumulo',
          outcome: 'outcome' in reading ? reading.outcome : undefined,
        })
      ),
      at('accumulo', T, { result: 'short', count: 8, max: 20 })
    );
    // However long after, it waits: only the turns played tell.
    expect(ready(asked, T + 99 * 60 * MIN)['/accumulo']).toMatchObject({
      ready: false,
      why: 'waits for an unlock',
    });
    // The turn that fills it, at any time, says so: ready at once, while the turn rests.
    const turn = (accumulo?: { ready: boolean; sure: boolean }) =>
      at('turn', T + 5 * MIN, {
        outcome: {
          kind: 'gain',
          bot: 'LoreGameBot',
          place: { name: 'Il Bosco', code: 'B1' },
          ...(accumulo === undefined ? {} : { accumulo }),
        },
        retryAt: T + 20 * MIN,
        unlocks: accumulo === undefined ? [] : ['/accumulo'],
      });
    const full = foldReadiness(
      LORE_READINESS.reduce(asked, turn({ ready: true, sure: true })),
      turn({ ready: true, sure: true })
    );
    expect(ready(full, T + 5 * MIN)['/accumulo']).toMatchObject({
      ready: true,
      since: T + 5 * MIN,
    });
    // A turn without the line: still not full.
    const not = foldReadiness(LORE_READINESS.reduce(asked, turn()), turn());
    expect(ready(not, T + 5 * MIN)['/accumulo']).toMatchObject({ ready: false });
  });
});

describe('the high-water mark (#18)', () => {
  const at = Date.parse('2026-11-06T12:00:00Z');
  const H = 3_600_000;
  const ev = (type: string, extra: Record<string, unknown>, t: number) =>
    ({
      type,
      t,
      chat: '-1001',
      playerName: 'bob',
      playerId: '2000',
      owner: false,
      ...extra,
    }) as unknown as BusEvent;
  const turnAt = (code: string, t: number) =>
    ev(
      'loregame.playerTurn',
      {
        command: '/lore',
        outcome: {
          kind: 'nothing',
          bot: 'LoreGameBot',
          reason: 'lost',
          place: { name: 'Un Posto', code },
        },
        message: '1',
        answer: '2',
      },
      t
    );
  const mark = (s: ReturnType<typeof initialState>) => s.players['2000']?.high_water ?? null;

  it('reads a step from a ladder place code alone', () => {
    expect([stepOf('B3'), stepOf('M10'), stepOf('N1')]).toEqual([3, 10, 1]);
    expect([stepOf('X'), stepOf('B'), stepOf('L4'), stepOf('b3')]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('rises with each higher step seen at, across ladders, and never goes down', () => {
    let s = reduce(initialState(), turnAt('B2', at));
    expect(mark(s)).toEqual({ step: 2, code: 'B2', as_of: '2026-11-06T12:00:00.000Z' });
    // A profile's whereabouts, on another ladder: higher.
    s = reduce(s, ev('loregame.profile', { location: { name: 'Altrove', code: 'M3' } }, at + H));
    expect(mark(s)).toMatchObject({ step: 3, code: 'M3' });
    // A lower step, then a refusal, an X and an arrival at the same step: no rise.
    s = reduce(s, turnAt('N1', at + 2 * H));
    s = reduce(
      s,
      ev('loregame.travel', { kind: 'refused', place: { name: 'Su', code: 'B9' } }, at + 3 * H)
    );
    s = reduce(s, turnAt('X', at + 4 * H));
    expect(mark(s)).toMatchObject({ step: 3, code: 'M3' });
    s = reduce(
      s,
      ev('loregame.travel', { kind: 'arrived', place: { name: 'Su', code: 'B4' } }, at + 5 * H)
    );
    s = reduce(
      s,
      ev('loregame.travel', { kind: 'here', place: { name: 'Giù', code: 'B1' } }, at + 6 * H)
    );
    expect(mark(s)).toMatchObject({ step: 4, code: 'B4' });
    expect(Object.keys(s.players['2000']?.steps_seen ?? {}).sort()).toEqual([
      'B1',
      'B2',
      'B4',
      'M3',
      'N1',
    ]);
    expect(stateSchema.safeParse(s).success).toBe(true);
  });

  it("counts only what was seen since the season's start, drawn again when it moves", () => {
    let s = reduce(initialState(), turnAt('B5', at));
    s = reduce(s, turnAt('B2', at + 2 * H));
    // The start set after the B5: the mark is the B2, seen since.
    s = reduce(s, {
      type: SEASON_EVENT,
      t: at + 3 * H,
      since: '2026-11-06T13:00:00.000Z',
    } as never);
    expect(s.season).toEqual({ since: '2026-11-06T13:00:00.000Z', stale: false });
    expect(mark(s)).toMatchObject({ step: 2, code: 'B2' });
    // A sighting before the start is not kept, and the start dropped those before it.
    s = reduce(s, turnAt('M9', at));
    expect(mark(s)).toMatchObject({ step: 2 });
    expect(Object.keys(s.players['2000']?.steps_seen ?? {})).toEqual(['B2']);
    // No start: everything kept counts, and what comes.
    s = reduce(s, { type: SEASON_EVENT, t: at + 4 * H, since: null } as never);
    expect(mark(s)).toMatchObject({ step: 2, code: 'B2' });
    s = reduce(s, turnAt('M9', at));
    expect(mark(s)).toMatchObject({ step: 9, code: 'M9' });
    // A start after everything seen: no mark until the next sighting.
    s = reduce(s, {
      type: SEASON_EVENT,
      t: at + 5 * H,
      since: '2026-11-07T00:00:00.000Z',
    } as never);
    expect(mark(s)).toBeNull();
    expect(
      reduce(s, { type: SEASON_EVENT, t: at + 6 * H, since: '2026-11-07T00:00:00.000Z' } as never)
    ).toBe(s);
  });

  it('takes a reset as the start, stale, dropping nothing; an older one changes nothing (#28)', () => {
    const reset = (t: number) =>
      ({ type: 'loregame.reset', t, chat: '-1001', message: '9' }) as never;
    let s = reduce(initialState(), turnAt('B5', at));
    s = reduce(s, reset(at + H));
    expect(s.season).toEqual({ since: new Date(at + H).toISOString(), stale: true });
    // Nothing dropped: the B5 seen before it still counts, until a rebuild.
    expect(mark(s)).toMatchObject({ step: 5, code: 'B5' });
    // An older reset, or the same, moves nothing; a later one moves the start.
    expect(reduce(s, reset(at))).toBe(s);
    expect(reduce(s, reset(at + H))).toBe(s);
    s = reduce(s, reset(at + 2 * H));
    expect(s.season.since).toBe(new Date(at + 2 * H).toISOString());
    // A start the owner set keeps the state stale.
    s = reduce(s, {
      type: SEASON_EVENT,
      t: at + 3 * H,
      since: new Date(at + 3 * H).toISOString(),
    } as never);
    expect(s.season).toEqual({ since: new Date(at + 3 * H).toISOString(), stale: true });
    // A reset as late as the start held, on a fresh state: the start, not stale.
    const fresh = reduce(initialState(), {
      type: SEASON_EVENT,
      t: at,
      since: new Date(at).toISOString(),
    } as never);
    expect(reduce(fresh, reset(at)).season).toEqual({
      since: new Date(at).toISOString(),
      stale: false,
    });
    expect(stateSchema.safeParse(s).success).toBe(true);
  });
});

describe('the marks through time, and a seed of sightings (#19)', () => {
  const at = Date.parse('2026-11-06T12:00:00Z');
  const H = 3_600_000;
  const iso = (t: number) => new Date(t).toISOString();
  const turnAt = (code: string, t: number, who = { playerName: 'bob', playerId: '2000' }) =>
    ({
      type: 'loregame.playerTurn',
      t,
      chat: '-1001',
      ...who,
      owner: false,
      command: '/lore',
      outcome: { kind: 'nothing', bot: 'LoreGameBot', reason: 'lost', place: { name: 'P', code } },
      message: '1',
      answer: '2',
    }) as unknown as BusEvent;
  const seed = (
    players: Record<string, Record<string, [number, number]>>,
    owner: string | null = null
  ) =>
    ({
      type: SIGHTINGS_EVENT,
      t: at + 100 * H,
      owner,
      players: Object.fromEntries(
        Object.entries(players).map(([id, steps]) => [
          id,
          {
            name: null,
            steps: Object.fromEntries(
              Object.entries(steps).map(([c, [f, l]]) => [c, { first: iso(f), last: iso(l) }])
            ),
          },
        ])
      ),
    }) as unknown as BusEvent;

  it('keeps when each step was first and last seen, and the mark as of any time', () => {
    let s = reduce(initialState(), turnAt('B1', at));
    s = reduce(s, turnAt('B2', at + H));
    s = reduce(s, turnAt('B1', at + 2 * H));
    s = reduce(s, turnAt('B3', at + 3 * H));
    const seen = s.players['2000']?.steps_seen ?? {};
    expect(seen['B1']).toEqual({ first: iso(at), last: iso(at + 2 * H) });
    expect(markAt(seen, null, at - 1)).toBeNull();
    expect(markAt(seen, null, at + 90 * 60_000)).toEqual({
      step: 2,
      code: 'B2',
      since: iso(at + H),
    });
    // Back at B1 later: the mark held is still B2's.
    expect(markAt(seen, null, at + 2 * H)).toMatchObject({ code: 'B2' });
    expect(markAt(seen, null)).toEqual({ step: 3, code: 'B3', since: iso(at + 3 * H) });
    // A season that began after B1 was first seen, before it was seen again: held from that
    // sighting alone, never from the start.
    const start = iso(at + 30 * 60_000);
    expect(markAt(seen, start, at + 45 * 60_000)).toBeNull();
    expect(markAt(seen, start, at + 2 * H)).toEqual({ step: 2, code: 'B2', since: iso(at + H) });
  });

  it("never dates a step from a sighting before the season's start (a reset's)", () => {
    // The reset at 19:21: Bob was at M7 two hours before it, of the season gone.
    const reset = '2026-08-17T19:21:00.000Z';
    const t = Date.parse(reset);
    const old = turnAt('M7', t - 2 * H);
    const season = { type: SEASON_EVENT, t, since: reset } as never;
    const climb = [
      turnAt('M1', t + H),
      turnAt('M6', t + 90 * 24 * H),
      turnAt('M7', t + 100 * 24 * H),
    ];
    const seenOf = (s: ReturnType<typeof initialState>) => s.players['2000']?.steps_seen ?? {};
    const mid = t + 50 * 24 * H;
    // The start known first (a rebuild), or set after it all (a live node's next start): M7 is
    // first reached when seen again this season, never at its start; before, M1 is the mark.
    for (const events of [
      [season, old, ...climb],
      [old, ...climb, season],
      [old, season, ...climb],
    ]) {
      const s = events.reduce(reduce, initialState());
      expect(seenOf(s)['M7']).toEqual({
        first: iso(t + 100 * 24 * H),
        last: iso(t + 100 * 24 * H),
      });
      expect(markAt(seenOf(s), reset, mid)).toEqual({ step: 1, code: 'M1', since: iso(t + H) });
      expect(markAt(seenOf(s), reset)).toMatchObject({ code: 'M7', since: iso(t + 100 * 24 * H) });
      expect(s.players['2000']?.high_water).toMatchObject({ code: 'M7' });
    }
    // A seed's span across the start: its last sighting alone is this season's.
    const seeded = reduce(
      reduce(initialState(), season),
      seed({ '2000': { B3: [t - H, t + 10 * H], B2: [t - 3 * H, t - 2 * H] } })
    );
    expect(seenOf(seeded)).toEqual({ B3: { first: iso(t + 10 * H), last: iso(t + 10 * H) } });
    // A kept span across it (0.62's), read: from its last too.
    expect(markAt({ B4: { first: iso(t - H), last: iso(t + 5 * H) } }, reset)).toEqual({
      step: 4,
      code: 'B4',
      since: iso(t + 5 * H),
    });
  });

  it('merges a seed by id, adds nothing a second time, and ties a name to it once linked', () => {
    let s = reduce(initialState(), turnAt('B3', at + 50 * H));
    // The seed: Bob's earlier steps, and Carol's, kept by her username alone so far.
    s = reduce(s, turnAt('M1', at + 50 * H, { playerName: 'carol', playerId: null } as never));
    const one = seed({
      '2000': { B1: [at, at + 10 * H], B3: [at + 20 * H, at + 30 * H] },
      '3000': { M4: [at, at] },
    });
    const merged = reduce(s, one);
    expect(merged.players['2000']?.steps_seen['B3']).toEqual({
      first: iso(at + 20 * H),
      last: iso(at + 50 * H),
    });
    expect(markAt(merged.players['2000']?.steps_seen ?? {}, null, at + 25 * H)).toMatchObject({
      code: 'B3',
    });
    expect(reduce(merged, one)).toBe(merged);
    expect(merged.players['3000']).toMatchObject({ high_water: { code: 'M4' } });
    // Carol's username identified as her id: her entry by username and the seed's merged, every
    // step of both, kept by her id alone.
    const linked = reduce(merged, {
      type: IDENTIFIED_EVENT,
      t: at + 60 * H,
      id: '3000',
      username: 'Carol',
    } as never);
    expect(Object.keys(linked.players).sort()).toEqual(['2000', '3000']);
    expect(Object.keys(linked.players['3000']?.steps_seen ?? {}).sort()).toEqual(['M1', 'M4']);
    expect(linked.players['3000']).toMatchObject({ high_water: { code: 'M4' } });
    expect(linked.players['3000']).not.toHaveProperty('name');
    expect(stateSchema.safeParse(linked).success).toBe(true);
  });

  it("takes the owner's id from a seed, and the owner's steps under their key", () => {
    let s: ReturnType<typeof initialState> = {
      ...initialState(),
      owner: { as_of: null, player: { username: 'alice' }, flow: null },
    };
    s = reduce(s, {
      type: 'loregame.playerTurn',
      t: at,
      chat: '-1001',
      playerName: 'alice',
      playerId: null,
      owner: true,
      command: '/lore',
      outcome: {
        kind: 'nothing',
        bot: 'LoreGameBot',
        reason: 'lost',
        place: { name: 'P', code: 'B1' },
      },
      message: '1',
      answer: '2',
    } as never);
    s = reduce(s, seed({ '1000': { B2: [at - H, at - H] } }, '1000'));
    expect(s.owner.player).toEqual({ id: '1000' });
    expect(Object.keys(s.players)).toEqual(['1000']);
    expect(s.players['1000']).toMatchObject({ high_water: { code: 'B2' } });
    // A seed that does not fit changes nothing.
    expect(reduce(s, { type: SIGHTINGS_EVENT, t: at, players: 'no' } as never)).toBe(s);
  });
});

describe('who created what (#20)', () => {
  const at = Date.parse('2026-11-06T12:00:00Z');
  /** A generator's outcome, paired, as the parser publishes it. */
  const generated = (o: Record<string, unknown> = {}): BusEvent =>
    ({
      type: 'loregame.generated',
      t: at,
      chat: '-1001',
      playerName: 'bob',
      playerId: '1001',
      owner: false,
      kind: 'item',
      name: 'La lampada blu 💡',
      code: 'B2',
      gained: null,
      reward: 0,
      cost: 0,
      removed: null,
      text: null,
      answer: '50',
      ...o,
    }) as unknown as BusEvent;
  const day = 86_400_000;

  it('keeps each one with its author, by its outcome’s message, and announces it', () => {
    const before = initialState();
    const s = reduce(before, generated());
    expect(s.creations['-1001/50']).toEqual({
      kind: 'item',
      name: 'La lampada blu 💡',
      code: 'B2',
      text: null,
      at: new Date(at).toISOString(),
      chat: '-1001',
      message: '50',
      source: 'live',
      author: { player: { id: '1001' }, via: 'seen' },
      history: [],
    });
    expect(stateSchema.safeParse(s).success).toBe(true);
    expect(announce(before, s, generated()).filter((a) => a.type === 'created')).toEqual([
      expect.objectContaining({
        type: 'created',
        payload: expect.objectContaining({
          id: '-1001/50',
          author: { player: { id: '1001' }, via: 'seen' },
        }),
      }),
    ]);
    // Heard again (a replay): one, nothing announced.
    expect(reduce(s, generated()).creations).toBe(s.creations);
    // A story by its text; one of a player not known, kept of no one; not one, none.
    const story = reduce(
      s,
      generated({ kind: 'story', name: null, code: 'B1', text: 'Un drago dorme.', answer: '51' })
    );
    expect(creationOf(story, { kind: 'story', text: 'Un drago dorme.' })).toMatchObject({
      id: '-1001/51',
    });
    const noOne = reduce(s, generated({ playerName: '', playerId: null, answer: '52' }));
    expect(noOne.creations['-1001/52']).toMatchObject({
      name: 'La lampada blu 💡',
      author: { player: null, via: 'seen' },
    });
    expect({ ...noOne, creations: null }).toEqual({ ...s, creations: null });
    // Its player told since: theirs.
    expect(reduce(noOne, generated({ answer: '52' })).creations['-1001/52']?.author).toEqual({
      player: { id: '1001' },
      via: 'seen',
    });
    expect(reduce(s, generated({ kind: 'nope', answer: '53' })).creations).toBe(s.creations);
  });

  it('the owner’s, by the account’s id and username', () => {
    const s0 = { ...initialState(), owner: { as_of: null, player: { id: '1000' }, flow: null } };
    const s = reduce(s0, generated({ owner: true, playerName: 'alice', playerId: '1000' }));
    // By id: a username is resolved to it by the node, through the people directory.
    expect(creationsOf(s, { player: '1000' })).toMatchObject([
      { author: { player: { id: '1000' } } },
    ]);
    expect(creationsOf(s, { player: 'ALICE' })).toEqual([]);
    expect(
      creationsOf(s, { player: '1000', kind: 'item', name: 'La lampada blu 💡' })
    ).toHaveLength(1);
    expect(creationsOf(s, { kind: 'story' })).toEqual([]);
    expect(creationsOf(s, { text: 'x' })).toEqual([]);
    expect(creationsOf(s, { since: '2026-12-01T00:00:00Z' })).toEqual([]);
    expect(creationOf(s, { id: '-1001/50' })).toMatchObject({ kind: 'item' });
    expect(creationOf(s, { id: 'nope' })).toBeNull();
    expect(creationOf(s, { kind: 'item' })).toBeNull();
    // The owner's, their id not told by the event: the account's.
    const mine = reduce(s0, generated({ owner: true, playerName: '', playerId: null }));
    expect(mine.creations['-1001/50']?.author).toEqual({ player: { id: '1000' }, via: 'seen' });
  });

  it('only this season’s: one made before its start is not kept, and a new start drops them', () => {
    let s = reduce(initialState(), generated());
    s = reduce(s, { ...generated({ answer: '60', name: 'Il sasso' }), t: at - day });
    expect(Object.keys(s.creations)).toHaveLength(2);
    const since = new Date(at - 3_600_000).toISOString();
    s = reduce(s, { type: SEASON_EVENT, t: at, since } as never);
    expect(Object.keys(s.creations)).toEqual(['-1001/50']);
    expect(
      reduce(s, { ...generated({ answer: '62', name: 'La foglia' }), t: at - day }).creations
    ).toBe(s.creations);
    expect(reduce(s, { type: SEASON_EVENT, t: at, since: null } as never).creations).toBe(
      s.creations
    );
  });

  it('an author known by username alone is known by their id alone once linked', () => {
    let s = reduce(initialState(), generated({ playerId: null }));
    expect(s.creations['-1001/50']?.author.player).toEqual({ username: 'bob' });
    s = reduce(s, {
      type: 'loregame.renamed',
      t: at,
      playerId: '1001',
      playerName: 'bobby',
      previousName: 'bob',
    } as never);
    expect(s.creations['-1001/50']?.author).toEqual({ player: { id: '1001' }, via: 'seen' });
    expect(creationOf(s, { id: '-1001/50' })?.author).toEqual({
      player: { id: '1001' },
      via: 'seen',
    });
    expect(creationsOf(s, { player: '1001' })).toHaveLength(1);
    expect(creationsOf(s, { player: 'bob' })).toHaveLength(0);
  });

  it('takes a seed’s, its authors by id, and an amendment no seed overrides', () => {
    const seeded = {
      type: CREATIONS_EVENT,
      t: at,
      creations: [
        {
          kind: 'item',
          name: 'La lampada blu 💡',
          code: 'B2',
          text: null,
          at: new Date(at).toISOString(),
          chat: '-1001',
          message: '50',
          author: { player: { id: '1001' }, via: 'seen' },
        },
        {
          kind: 'item',
          name: 'Il sasso',
          code: 'B1',
          text: null,
          at: new Date(at - day).toISOString(),
          chat: '-1001',
          message: '40',
          author: { player: { id: '1001' }, via: 'seen' },
        },
      ],
    } as never;
    const season = reduce(initialState(), {
      type: SEASON_EVENT,
      t: at,
      since: new Date(at - 3_600_000).toISOString(),
    } as never);
    let s = reduce(season, seeded);
    expect(Object.keys(s.creations)).toEqual(['-1001/50']);
    expect(s.creations['-1001/50']?.source).toBe('export');
    expect(announce(season, s, seeded)).toEqual([]);
    expect(reduce(s, seeded)).toBe(s);
    expect(reduce(s, { type: CREATIONS_EVENT, t: at, creations: 'no' } as never)).toBe(s);
    // Amended: kept in its history, announced, and a seed after leaves it.
    const amend = {
      type: AMEND_EVENT,
      t: at + 1_000,
      id: '-1001/50',
      playerId: '2002',
      playerName: 'carol',
      reason: 'a forwarded confirmation',
    } as never;
    const before = s;
    s = reduce(s, amend);
    expect(s.creations['-1001/50']).toMatchObject({
      author: { player: { id: '2002' }, via: 'amended' },
      history: [{ before: { player: { id: '1001' } }, reason: 'a forwarded confirmation' }],
    });
    expect(announce(before, s, amend)).toEqual([
      expect.objectContaining({
        type: 'creationAmended',
        payload: expect.objectContaining({
          id: '-1001/50',
          before: { id: '1001' },
          reason: 'a forwarded confirmation',
        }),
      }),
    ]);
    expect(reduce(s, seeded).creations['-1001/50']?.author.player).toEqual({ id: '2002' });
    // A creation never seen, added, its author by their id alone.
    s = reduce(
      s,
      generated({ playerName: 'dave', playerId: '3003', answer: '70', name: 'Il ramo' })
    );
    const add = {
      type: AMEND_EVENT,
      t: at,
      kind: 'guardian',
      name: 'Gino',
      playerId: '3003',
      reason: 'owner',
    } as never;
    const added = reduce(s, add);
    expect(added.creations['guardian:Gino']).toMatchObject({
      source: 'amended',
      author: { player: { id: '3003' }, via: 'amended' },
    });
    expect(announce(s, added, add)).toMatchObject([
      { type: 'creationAmended', payload: { before: null, reason: 'owner' } },
    ]);
    expect(announce(s, s, add)).toEqual([]);
    const none = { type: AMEND_EVENT, t: at, id: 'nope', playerId: '1', reason: 'x' } as never;
    expect(reduce(s, none)).toBe(s);
    expect(reduce(s, { type: AMEND_EVENT, t: at, reason: 'x' } as never)).toBe(s);
  });
});

describe('who discovered what (#22)', () => {
  const MIN = 60_000;
  const at = (min: number) => new Date(T + min * MIN).toISOString();
  const ev = (type: string, min: number, payload: Record<string, unknown>): BusEvent =>
    ({
      type: `loregame.${type}`,
      t: T + min * MIN,
      chat: '-1001',
      owner: false,
      ...payload,
    }) as unknown as BusEvent;
  const listed = (name: string, qty = 1, rarity = 'B1') => ({
    item: name,
    qty,
    rarity,
    tags: [],
    level: null,
  });
  /** A username identified as an id, as the node hands the reducer (game-bots 0.67.0). */
  const identified = (id: string, username: string): BusEvent =>
    ({ type: IDENTIFIED_EVENT, t: T, id, username }) as unknown as BusEvent;
  const found = (player: string, id: string | null, item: string, min: number, answer = '9') =>
    ev('playerTurn', min, {
      playerName: player,
      ...(id === null ? {} : { playerId: id }),
      command: '/avventura',
      outcome: { bot: 'LoreGameBot', kind: 'gain', item, rarity: 'B1', tags: [] },
      answer,
    });

  it('keeps each item’s first drop, sighting in an inventory, level-up or craft, by whom', () => {
    const s = [
      found('bob', '2000', 'un sasso', 0),
      // Again, later, by another: the first is kept.
      found('carol', '3000', 'un sasso', 5, '10'),
      ev('inventory', 6, {
        playerName: 'dave',
        filter: null,
        items: [listed('una pigna'), listed('un sasso')],
        cut: false,
        page: null,
        message: '11',
      }),
      ev('levelUp', 7, {
        chat: '@LoreGameBot',
        playerName: 'alice',
        owner: true,
        level: 3,
        coins: 0,
        skillPoints: 1,
        items: [listed('un faro')],
        other: [],
      }),
      // Named, never discovered: a generator's outcome; a gift the parser told only in part.
      ev('generated', 8, {
        playerName: 'erin',
        kind: 'item',
        name: 'Il nuovo',
        code: 'B2',
        gained: null,
        reward: 0,
        cost: 0,
        removed: null,
        answer: '12',
      }),
      ev('gift', 9, { playerName: 'erin', kind: 'item', item: 'un dono', qty: 1, to: 'bob' }),
    ].reduce(reduce, initialState());
    const sasso = {
      at: at(0),
      by: { id: '2000' },
      via: 'drop',
      chat: '-1001',
      message: '9',
      place: null,
    };
    // In a group: its first ownership there is itself.
    expect(s.discoveries.items['un sasso']).toEqual({ ...sasso, group: sasso });
    expect(s.discoveries.items['una pigna']).toMatchObject({
      by: { username: 'dave' },
      via: 'inventory',
      message: '11',
    });
    // The owner's, as the state knows them: by their username, no id told.
    expect(s.discoveries.items['un faro']).toMatchObject({
      by: { username: 'alice' },
      via: 'level-up',
      chat: '@LoreGameBot',
    });
    expect(Object.keys(s.discoveries.items).sort()).toEqual(['un faro', 'un sasso', 'una pigna']);
    // A discoverer by username alone, then their username identified: by their id alone, the
    // earlier discovery too, and the events after it.
    const before = reduce(s, found('erin', null, 'un vaso', 11, '20'));
    expect(before.discoveries.items['un vaso']?.by).toEqual({ username: 'erin' });
    expect(discoveriesView(before, { player: 'ERIN' }).map((d) => d.name)).toEqual(['un vaso']);
    const relinked = [identified('5000', 'Erin'), found('erin', '5000', 'un fico', 13)].reduce(
      reduce,
      before
    );
    expect(relinked.discoveries.items['un vaso']?.by).toEqual({ id: '5000' });
    expect(relinked.discoveries.items['un fico']?.by).toEqual({ id: '5000' });
    // The owner's own turn names no player: theirs.
    expect(reduce(s, gain('un ramo')).discoveries.items['un ramo']).toMatchObject({
      by: { username: 'alice' },
      via: 'drop',
    });
    // Once a discoverer's username is identified, theirs is their id.
    const linked = [identified('4000', 'dave'), found('dave', '4000', 'un altro', 10, '13')].reduce(
      reduce,
      s
    );
    expect(linked.discoveries.items['una pigna']?.by).toEqual({ id: '4000' });
    // The reads: the earliest first, of a kind, by a discoverer (id or username), since a time.
    expect(discoveriesView(linked, { player: '4000' }).map((d) => d.name)).toEqual([
      'una pigna',
      'un altro',
    ]);
    expect(discoveriesView(linked, { player: '2000', kind: 'item' })).toMatchObject([
      { kind: 'item', name: 'un sasso', via: 'drop' },
    ]);
    expect(discoveriesView(linked, { since: at(7) }).map((d) => d.name)).toEqual([
      'un faro',
      'un altro',
    ]);
    expect(discoveryOf(linked, { kind: 'item', name: 'un sasso' })).toMatchObject({
      by: { id: '2000' },
    });
    expect(discoveryOf(linked, { kind: 'recipe', name: 'un sasso' })).toBeNull();
  });

  it('keeps each recipe’s first craft: the recipe, the item it gave, its story', () => {
    const recipes = ev('recipes', 0, {
      playerName: 'bob',
      recipes: [{ name: 'La zuppa', level: 2, lacking: 0, starred: false }],
    });
    const needs = ev('recipe', 1, {
      playerName: 'bob',
      name: 'La zuppa',
      lacking: [],
      held: [listed('una pentola'), listed('una rapa', 2)],
    });
    const made = (min: number, player: string, used: unknown[], item: string, story?: string) =>
      ev('recipeMade', min, {
        playerName: player,
        used,
        made: listed(item, 1, 'L1'),
        ...(story === undefined ? {} : { story }),
        answer: String(min),
      });
    const s = [
      recipes,
      needs,
      made(2, 'bob', [listed('una pentola'), listed('una rapa', 2)], 'il brodo', 'e mescoli.'),
      made(3, 'carol', [listed('una pentola'), listed('una rapa', 2)], 'il brodo', 'e mescoli.'),
      // A recipe the state does not know: by the item it gave.
      made(4, 'carol', [listed('un sasso')], 'la polvere'),
    ].reduce(reduce, initialState());
    expect(s.discoveries.recipes).toEqual({
      'La zuppa': {
        at: at(2),
        by: { username: 'bob' },
        chat: '-1001',
        message: '2',
        place: null,
        recipe: 'La zuppa',
        item: 'il brodo',
        rarity: 'L1',
        story: 'e mescoli.',
      },
      'la polvere': expect.objectContaining({ recipe: null, item: 'la polvere', story: null }),
    });
    // The item it gave is discovered too, by its craft.
    expect(s.discoveries.items['il brodo']).toMatchObject({
      via: 'craft',
      by: { username: 'bob' },
    });
    expect(discoveryOf(s, { kind: 'recipe', name: 'La zuppa' })).toMatchObject({
      kind: 'recipe',
      item: 'il brodo',
    });
    expect(discoveriesView(s, { kind: 'recipe' }).map((d) => d.name)).toEqual([
      'La zuppa',
      'la polvere',
    ]);
  });

  it('keeps the season’s alone, the earliest of each, and announces each new one', () => {
    const season = (min: number) =>
      ({
        type: SEASON_EVENT,
        t: T + min * MIN,
        since: at(min),
      }) as unknown as BusEvent;
    // Out of order: the earlier drop, heard later, is kept.
    let s = [found('carol', '3000', 'un sasso', 5), found('bob', '2000', 'un sasso', 1)].reduce(
      reduce,
      initialState()
    );
    expect(s.discoveries.items['un sasso']?.by).toEqual({ id: '2000' });
    // A new season drops what came before it, and what is told from before it is not kept.
    s = reduce(s, season(3));
    expect(s.discoveries.items).toEqual({});
    s = reduce(s, found('bob', '2000', 'un sasso', 2));
    expect(s.discoveries.items).toEqual({});
    // Its announcement, once: a discovery new, not one known.
    const e = found('carol', '3000', 'un sasso', 6);
    const after = reduce(s, e);
    expect(announce(s, after, e).filter((a) => a.type === 'discovery')).toEqual([
      {
        type: 'discovery',
        payload: {
          kind: 'item',
          name: 'un sasso',
          at: at(6),
          by: { id: '3000' },
          via: 'drop',
          chat: '-1001',
          message: '9',
          place: null,
          group: {
            at: at(6),
            by: { id: '3000' },
            via: 'drop',
            chat: '-1001',
            message: '9',
            place: null,
          },
        },
      },
    ]);
    const again = found('bob', '2000', 'un sasso', 7);
    expect(
      announce(after, reduce(after, again), again).filter((a) => a.type === 'discovery')
    ).toEqual([]);
  });
});

describe('an item, discovered by its first owner', () => {
  const MIN = 60_000;
  const at = (min: number) => new Date(T + min * MIN).toISOString();
  const ev = (type: string, min: number, payload: Record<string, unknown>): BusEvent =>
    ({
      type: `loregame.${type}`,
      t: T + min * MIN,
      chat: '-1001',
      owner: false,
      ...payload,
    }) as unknown as BusEvent;
  const GENERATORE = 'un generatore di oggetti';
  const season = (min: number) =>
    ({ type: SEASON_EVENT, t: T + min * MIN, since: at(min) }) as unknown as BusEvent;
  const shop = (min: number, items: { item: string; rarity: string; tags?: string[] }[]) =>
    ev('shop', min, {
      player: 'alice',
      playerName: 'alice',
      sagra: null,
      items: items.map((i) => ({ tags: [], price: 100, bought: false, ...i })),
      message: String(min),
    });
  const drop = (min: number, player: string, id: string, item: string, rarity: string) =>
    ev('playerTurn', min, {
      playerName: player,
      playerId: id,
      command: '/avventura',
      outcome: { bot: 'LoreGameBot', kind: 'gain', item, rarity, tags: [] },
      answer: String(min),
    });
  const listing = (min: number, player: string, item: string, rarity: string) =>
    ev('inventory', min, {
      playerName: player,
      filter: null,
      items: [{ item, qty: 3, rarity, tags: ['generatore'], level: null }],
      cut: false,
      page: null,
      message: String(min),
    });
  const purchase = (min: number, player: string, item: string, rarity: string) =>
    ev('purchase', min, { player, item, rarity, tags: [], price: 100, qty: 1 });
  const gift = (min: number, item: string) =>
    ev('gift', min, { player: 'carol', kind: 'item', to: 'bob', toOwner: false, item, qty: 1 });
  const discoveries = (before: LoreState, e: BusEvent) =>
    announce(before, reduce(before, e), e).filter((a) => a.type === 'discovery');

  it('a generator a player owns already: another’s drop of one later is no news', () => {
    for (const owned of [
      listing(5, 'dave', GENERATORE, 'X'),
      purchase(5, 'dave', GENERATORE, 'X'),
    ]) {
      const s = [season(0), owned].reduce(reduce, initialState());
      const dropped = drop(60, 'bob', '2000', GENERATORE, 'X');
      expect(discoveries(s, dropped)).toEqual([]);
      expect(reduce(s, dropped).discoveries.items[GENERATORE]).toMatchObject({
        at: at(5),
        by: { username: 'dave' },
      });
    }
  });

  it('an item never owned is found by its first drop, and announced', () => {
    const s = reduce(initialState(), season(0));
    expect(discoveries(s, drop(5, 'bob', '2000', 'un uovo strano', 'R+'))).toMatchObject([
      {
        payload: {
          kind: 'item',
          name: 'un uovo strano',
          via: 'drop',
          at: at(5),
          by: { id: '2000' },
        },
      },
    ]);
  });

  it('a purchase finds it by the buyer, a gift by the giver; a shop listing, nothing', () => {
    const s = reduce(initialState(), season(0));
    const listed = shop(1, [
      { item: GENERATORE, rarity: 'X', tags: ['generatore'] },
      { item: 'una pigna', rarity: 'B1' },
    ]);
    expect(reduce(s, listed).discoveries.items).toEqual({});
    expect(discoveries(s, listed)).toEqual([]);
    const bought = purchase(2, 'bob', 'una pigna', 'B1');
    // Announced as any other: its `via` tells a purchase.
    expect(discoveries(s, bought)).toMatchObject([
      { payload: { name: 'una pigna', via: 'purchase', by: { username: 'bob' }, at: at(2) } },
    ]);
    const after = [listed, bought, gift(3, 'un elmo'), gift(4, 'una pigna')].reduce(reduce, s);
    expect(after.discoveries.items['un elmo']).toMatchObject({
      at: at(3),
      by: { username: 'carol' },
      via: 'gift',
      chat: '-1001',
    });
    // Owned before: the gift is no news.
    expect(after.discoveries.items['una pigna']).toMatchObject({ via: 'purchase' });
    expect(Object.keys(after.discoveries.items).sort()).toEqual(['un elmo', 'una pigna']);
    // A gift of coins finds nothing.
    const coins = ev('gift', 5, {
      player: 'carol',
      kind: 'coins',
      to: 'bob',
      toOwner: false,
      coins: 5,
    });
    expect(reduce(after, coins).discoveries).toBe(after.discoveries);
  });

  it('an L1 craft and a B2 drop are found as before', () => {
    const s = [
      season(0),
      drop(1, 'bob', '2000', 'un ramo', 'B2'),
      ev('recipeMade', 2, {
        playerName: 'bob',
        used: [{ item: 'un ramo', qty: 1, rarity: 'B2', tags: [], level: null }],
        made: { item: 'un bastone', qty: 1, rarity: 'L1', tags: [], level: null },
        answer: '2',
      }),
    ].reduce(reduce, initialState());
    expect(s.discoveries.items['un ramo']).toMatchObject({ via: 'drop', at: at(1) });
    expect(s.discoveries.items['un bastone']).toMatchObject({ via: 'craft', at: at(2) });
  });

  it('is found, by the migration to 0.63.0, at the earliest ownership the state knows', () => {
    const base = reduce(initialState(), season(0));
    const held = (date: string | null, via: Holding['via']): Holding => ({
      qty: 2,
      exact: true,
      date,
      via,
      rarity: 'X',
      tags: [],
    });
    const inventory = (items: Record<string, Holding>) => ({ ...base.inventory, items });
    const s: LoreState = {
      ...base,
      owner: { as_of: null, player: { id: '1000' }, flow: null },
      inventory: inventory({ 'un faro': held(at(20), 'level-up') }),
      players: {
        '2000': {
          ...initialPlayer(at(0)),
          inventory: inventory({
            [GENERATORE]: held(at(30), 'listing'),
            'un elmo': held(at(-10), 'purchase'),
            'un vaso': held(null, 'drop'),
          }),
        },
        dave: {
          ...initialPlayer(at(0)),
          inventory: inventory({
            [GENERATORE]: held(at(10), 'purchase'),
            'una rapa': held(at(40), 'recipe'),
            'un sasso': held(at(50), 'used'),
            'un dono': held(at(55), 'gift'),
          }),
        },
      },
      // As 0.62 kept them: no `group`.
      discoveries: {
        items: {
          // Recorded by a later drop: the earliest owner wins.
          [GENERATORE]: {
            at: at(600),
            by: { id: '3000' },
            via: 'drop',
            chat: '-1001',
            message: '9',
            place: null,
          },
          // Found earlier than any holding says: kept.
          'un faro': {
            at: at(1),
            by: { id: '2000' },
            via: 'inventory',
            chat: '-1001',
            message: '8',
            place: null,
          },
        },
        recipes: {},
      } as unknown as LoreState['discoveries'],
    };
    const d = ownedFound(s);
    // No group ownership known: the migration to 0.76.0, after it, looks for one.
    const none = { chat: null, message: null, place: null, group: null };
    expect(d.items).toEqual({
      [GENERATORE]: { at: at(10), by: { username: 'dave' }, via: 'purchase', ...none },
      'un faro': s.discoveries.items['un faro'],
      'una rapa': { at: at(40), by: { username: 'dave' }, via: 'craft', ...none },
      'un sasso': { at: at(50), by: { username: 'dave' }, via: 'drop', ...none },
      'un dono': { at: at(55), by: { username: 'dave' }, via: 'inventory', ...none },
    });
    // Nothing more to find: the same discoveries.
    expect(ownedFound({ ...s, discoveries: d })).toBe(d);
    // Without a season's start, every holding counts; the owner's are theirs.
    const all = ownedFound({
      ...s,
      season: { since: null, stale: false },
      discoveries: { items: {}, recipes: {} },
    }).items;
    expect(all['un elmo']).toMatchObject({ at: at(-10), by: { id: '2000' } });
    expect(all['un faro']).toMatchObject({
      at: at(20),
      by: { id: '1000' },
      via: 'level-up',
    });
  });

  it('keeps its first ownership in a group: each way of owning one, never a shop listing or a forwarded creation', () => {
    const DM = '@LoreGameBot';
    const item = 'una conchiglia';
    // Found in a private chat first: no group ownership yet.
    const s = [season(0), { ...drop(1, 'alice', '1000', item, 'B1'), chat: DM }].reduce(
      reduce,
      initialState()
    );
    const discovered = s.discoveries.items[item];
    expect(discovered).toMatchObject({ at: at(1), chat: DM, via: 'drop', group: null });
    const ways: [DiscoveryVia, BusEvent][] = [
      ['drop', drop(10, 'bob', '2000', item, 'B1')],
      [
        'drop',
        ev('used', 10, {
          player: 'bob',
          item: 'una lampada',
          found: [{ item, rarity: 'B1', tags: [], level: null }],
        }),
      ],
      [
        'level-up',
        ev('levelUp', 10, {
          player: 'bob',
          level: 5,
          items: [{ item, qty: 1, rarity: 'B1', tags: [] }],
        }),
      ],
      ['inventory', listing(10, 'bob', item, 'B1')],
      [
        'craft',
        ev('recipeMade', 10, {
          playerName: 'bob',
          used: [],
          made: { item, qty: 1, rarity: 'L1', tags: [], level: null },
          answer: '10',
        }),
      ],
      ['purchase', purchase(10, 'bob', item, 'B1')],
      ['gift', gift(10, item)],
    ];
    for (const [via, e] of ways) {
      const after = reduce(s, e);
      // The discovery as it was, its first ownership in a group set; no news.
      const group = after.discoveries.items[item]?.group;
      expect(after.discoveries.items[item]).toEqual({ ...discovered, group });
      expect(group).toMatchObject({ at: at(10), via, chat: '-1001' });
      // (A craft's recipe is a discovery of its own.)
      expect(
        discoveries(s, e).filter((a) => (a.payload as { kind: string }).kind === 'item')
      ).toEqual([]);
      // A later one in a group moves it not.
      const later = reduce(after, drop(20, 'dave', '4000', item, 'B1'));
      expect(later.discoveries.items[item]).toBe(after.discoveries.items[item]);
    }
    // A shop listing in the group, a forwarded creation: no ownership.
    const forwarded = {
      type: FORWARDED_EVENT,
      t: T + 10 * MIN,
      item,
      rarity: 'X',
      at: at(10),
    } as unknown as BusEvent;
    for (const e of [shop(10, [{ item, rarity: 'B1' }]), forwarded])
      expect(reduce(s, e).discoveries).toBe(s.discoveries);
  });

  it('is given its first ownership in a group, by the migration to 0.76.0, from what the state keeps', () => {
    const base = reduce(initialState(), season(0));
    const DM = '@LoreGameBot';
    const discovery = (min: number, chat: string | null, via: DiscoveryVia = 'drop') => ({
      at: at(min),
      by: { id: '2000' },
      via,
      chat,
      message: String(min),
      place: null,
    });
    /** A recipe's first craft, of `item`. */
    const crafted = (min: number, chat: string, recipe: string, item: string) => {
      const { via: _, ...d } = discovery(min, chat);
      return { ...d, recipe, item, rarity: 'L1', story: null };
    };
    const held = (min: number): Holding => ({
      qty: 1,
      exact: true,
      date: at(min),
      via: 'listing',
      rarity: 'B1',
      tags: [],
    });
    const s: LoreState = {
      ...base,
      players: {
        // Their latest listing, in the group.
        dave: {
          ...initialPlayer(at(0)),
          listing: {
            chat: '-1001',
            message: '30',
            items: { 'un ramo': held(30), 'un fico': held(30) },
            cut: false,
          },
        },
        // Theirs, in private.
        erin: {
          ...initialPlayer(at(0)),
          listing: { chat: DM, message: '25', items: { 'un vaso': held(25) }, cut: false },
        },
        frank: { ...initialPlayer(at(0)), listing: null },
      },
      // As 0.75 kept them: no `group`.
      discoveries: {
        items: {
          'un sasso': discovery(5, '-1001'),
          'una conchiglia': discovery(5, DM),
          'un ramo': discovery(5, DM),
          'un fico': discovery(5, null, 'inventory'),
          'un vaso': discovery(5, DM),
        },
        recipes: {
          // Crafted in the group: the item it gave, the crafter's.
          'La zuppa': {
            ...crafted(20, '-1001', 'La zuppa', 'una conchiglia'),
            by: { username: 'carol' },
          },
          // In private: none.
          'Il brodo': crafted(8, DM, 'Il brodo', 'un vaso'),
        },
      } as unknown as LoreState['discoveries'],
    };
    const d = groupFound(s).items;
    // In a group: itself.
    expect(d['un sasso']?.group).toEqual(discovery(5, '-1001'));
    // A recipe's first craft in a group.
    expect(d['una conchiglia']?.group).toEqual({
      at: at(20),
      by: { username: 'carol' },
      via: 'craft',
      chat: '-1001',
      message: '20',
      place: null,
    });
    // A page of a player's latest listing in a group, theirs at its time; told nowhere, the same.
    for (const name of ['un ramo', 'un fico'])
      expect(d[name]?.group).toEqual({
        at: at(30),
        by: { username: 'dave' },
        via: 'inventory',
        chat: '-1001',
        message: '30',
        place: null,
      });
    // In private alone: none.
    expect(d['un vaso']?.group).toBeNull();
    // Each given one: nothing more to find.
    const given = { ...s, discoveries: groupFound(s) };
    expect(groupFound(given)).toBe(given.discoveries);
    // A state without them: none.
    expect(groupFound({})).toEqual({ items: {}, recipes: {} });
  });
});

describe('a recipe created, and where each discovery happened (#24)', () => {
  const MIN = 60_000;
  const ev = (type: string, min: number, payload: Record<string, unknown>): BusEvent =>
    ({
      type: `loregame.${type}`,
      t: T + min * MIN,
      chat: '-1001',
      owner: false,
      ...payload,
    }) as unknown as BusEvent;
  const PLACE = { name: 'Il Bosco Inventato', code: 'B1' };
  const turn = (min: number, item: string, place?: typeof PLACE) =>
    ev('playerTurn', min, {
      playerName: 'bob',
      playerId: '2000',
      command: '/avventura',
      outcome: {
        bot: 'LoreGameBot',
        kind: 'gain',
        item,
        rarity: 'B1',
        tags: [],
        ...(place === undefined ? {} : { place }),
      },
      answer: String(min),
    });
  const listed = (name: string) => ({ item: name, qty: 1, rarity: 'B1', tags: [], level: null });

  it('keeps a drop’s place, and a listing’s from the player’s last turn', () => {
    const s = [
      turn(0, 'un sasso', PLACE),
      ev('inventory', 1, {
        playerName: 'bob',
        playerId: '2000',
        filter: null,
        items: [listed('una pigna')],
        cut: false,
        page: null,
        message: '9',
      }),
    ].reduce(reduce, initialState());
    expect(s.discoveries.items['un sasso']?.place).toEqual(PLACE);
    expect(s.discoveries.items['una pigna']?.place).toEqual(PLACE);
    // A player never seen at a place: none.
    expect(
      reduce(initialState(), turn(0, 'un ramo')).discoveries.items['un ramo']?.place
    ).toBeNull();
  });

  it('keeps a recipe created with what it gives, and names a craft’s recipe by its story', () => {
    const created = ev('generated', 0, {
      playerName: 'carol',
      playerId: '3000',
      kind: 'recipe',
      name: 'La zuppa fredda 🥣',
      code: 'L2',
      text: 'e soffi.',
      gained: { item: 'una ciotola sbeccata', rarity: 'L2', tags: [], level: null },
      used: [{ ...listed('un cucchiaio'), qty: 1 }],
      reward: 0,
      cost: 60,
      removed: null,
      answer: '5',
    });
    const craft = ev('recipeMade', 10, {
      playerName: 'dave',
      playerId: '4000',
      used: [listed('un cucchiaio')],
      made: { ...listed('una ciotola sbeccata'), rarity: 'L2' },
      story: 'e soffi.',
      answer: '11',
    });
    const s = [created, craft].reduce(reduce, initialState());
    expect(creationsOf(s, { kind: 'recipe' })).toMatchObject([
      {
        name: 'La zuppa fredda 🥣',
        code: 'L2',
        text: 'e soffi.',
        gives: 'una ciotola sbeccata',
        author: { player: { id: '3000' } },
      },
    ]);
    expect(s.discoveries.recipes['La zuppa fredda 🥣']).toMatchObject({
      recipe: 'La zuppa fredda 🥣',
      item: 'una ciotola sbeccata',
      story: 'e soffi.',
      by: { id: '4000' },
    });
    // A story no recipe created recites, and another product: by the item it gave.
    const other = reduce(s, {
      ...craft,
      t: T + 20 * MIN,
      used: [listed('un ramo')],
      made: listed('un falò'),
      story: 'e basta.',
    } as unknown as BusEvent);
    expect(Object.keys(other.discoveries.recipes)).toEqual(['La zuppa fredda 🥣', 'un falò']);
  });
});

describe('the guardians (#31)', () => {
  const MIN = 60_000;
  const GINO = 'Gino il Rospo 🐸';
  const iso = (t: number): string => new Date(t).toISOString();
  /** A guardian made, as the parser publishes it. */
  const made = (name: string, o: Record<string, unknown> = {}): BusEvent =>
    ({
      type: 'loregame.generated',
      t: T,
      chat: '-1001',
      playerName: 'bob',
      playerId: '1001',
      owner: false,
      kind: 'guardian',
      name,
      code: 'L3',
      gained: null,
      reward: 50,
      cost: 0,
      removed: null,
      text: null,
      answer: '60',
      ...o,
    }) as unknown as BusEvent;
  /** A turn of carol's that fought `enemy`. */
  const fought = (enemy: string, level: number, t: number, answer = '70'): BusEvent =>
    ({
      type: 'loregame.playerTurn',
      t,
      chat: '-1001',
      player: 'carol',
      owner: false,
      command: '/lore',
      outcome: {
        kind: 'nothing',
        bot: 'LoreGameBot',
        fight: { enemy: { name: enemy, level }, result: 'lost', player: { name: 'C', level: 2 } },
      },
      message: '69',
      answer,
    }) as unknown as BusEvent;

  it('keeps each one made or fought, its author its creation’s, by name or by author', () => {
    let s = reduce(initialState(), made(GINO, { confirmation: '58' }));
    s = reduce(s, fought(GINO, 4, T + 10 * MIN));
    s = reduce(s, fought('Rino 🦏', 6, T + 20 * MIN, '80'));
    expect(stateSchema.safeParse(s).success).toBe(true);
    expect(s.bestiary[GINO]).toEqual({
      level: 4,
      as_of: iso(T + 10 * MIN),
      first: iso(T),
      confirmation: { chat: '-1001', message: '58', at: iso(T) },
      fought: { chat: '-1001', message: '70', at: iso(T + 10 * MIN) },
      media: [],
    });
    // Heard again: the same section.
    expect(reduce(s, fought(GINO, 4, T + 10 * MIN)).bestiary).toBe(s.bestiary);
    expect(bestiaryOf(s).map((g) => [g.name, g.level, g.author])).toEqual([
      [GINO, 4, { id: '1001' }],
      ['Rino 🦏', 6, null],
    ]);
    expect(bestiaryOf(s, { name: 'Rino 🦏' })).toMatchObject([{ creation: null, picture: null }]);
    expect(bestiaryOf(s, { author: '1001' }).map((g) => g.name)).toEqual([GINO]);
    expect(bestiaryOf(s, { author: 'carol' })).toEqual([]);
  });

  it('takes a backfill’s sightings, and none before the season’s start', () => {
    const since = { type: SEASON_EVENT, t: T, since: iso(T) } as BusEvent;
    const s0 = reduce(initialState(), since);
    const sightings = [
      { name: GINO, level: 3, via: 'made', chat: '-1001', message: '58', at: iso(T + MIN) },
      { name: 'Vecchio 🦕', level: 9, via: 'fight', chat: '-1001', message: '1', at: iso(T - MIN) },
    ];
    const s = reduce(s0, { type: BESTIARY_EVENT, t: T + 60 * MIN, sightings } as BusEvent);
    expect(Object.keys(s.bestiary)).toEqual([GINO]);
    expect(reduce(s, { type: BESTIARY_EVENT, t: T, sightings: 'x' } as BusEvent)).toBe(s);
    expect(reduce(s0, fought(GINO, 4, T - MIN)).bestiary).toBe(s0.bestiary);
    // A new start (a rebuild's) drops those seen only before it.
    const later = { type: SEASON_EVENT, t: T, since: iso(T + 2 * MIN) } as BusEvent;
    expect(reduce(s, later).bestiary).toEqual({});
    expect(reduce(s, { ...later, since: null }).bestiary).toBe(s.bestiary);
  });

  it('takes one a forwarded creation names, by its message’s time, none before the season', () => {
    const since = { type: SEASON_EVENT, t: T, since: iso(T) } as BusEvent;
    const s0 = reduce(initialState(), since);
    const forwarded = (at: number, o: Record<string, unknown> = {}): BusEvent =>
      ({
        type: GUARDIAN_FORWARDED_EVENT,
        t: T + 60 * MIN,
        name: 'Nino 🦔',
        level: 'L2',
        at: iso(at),
        ...o,
      }) as unknown as BusEvent;
    const s = reduce(s0, forwarded(T + MIN));
    expect(stateSchema.safeParse(s).success).toBe(true);
    expect(s.bestiary['Nino 🦔']).toEqual({
      level: 2,
      as_of: iso(T + MIN),
      first: iso(T + MIN),
      confirmation: null,
      fought: null,
      media: [],
    });
    // No creation names it: no author.
    expect(bestiaryOf(s)).toMatchObject([{ name: 'Nino 🦔', author: null, picture: null }]);
    expect(reduce(s, forwarded(T + 2 * MIN))).toBe(s);
    expect(reduce(s0, forwarded(T - MIN))).toBe(s0);
    expect(reduce(s0, forwarded(T, { level: 'due' }))).toBe(s0);
  });
});

describe('a generator’s flow, kept (#27)', () => {
  const flow = (o: Record<string, unknown>, t = T): BusEvent =>
    ({
      type: 'loregame.flow',
      t,
      chat: '-1001',
      open: true,
      flow: 'recipe',
      step: 'picker',
      owner: false,
      message: '7',
      ...o,
    }) as unknown as BusEvent;
  const at = new Date(T).toISOString();

  it('keeps the owner’s as the state’s own, another’s in their record, none once closed', () => {
    const s0 = initialState();
    const mine = reduce(s0, flow({ owner: true, playerName: 'alice', playerId: null }));
    expect(mine.owner.flow).toEqual({ flow: 'recipe', since: at, chat: '-1001' });
    // The owner's record among the players is not where it is kept.
    expect(playerOf(mine, 'alice')?.flow ?? null).toBeNull();
    const closed = reduce(mine, flow({ owner: true, open: false, step: 'cancel' }));
    expect(closed.owner.flow).toBeNull();
    // Closed again: nothing to change.
    expect(reduce(closed, flow({ owner: true, open: false }))).toBe(closed);
    const bob = reduce(s0, flow({ playerName: 'bob', playerId: null, flow: null }));
    expect(bob.players['bob']?.flow).toEqual({ flow: null, since: at, chat: '-1001' });
    expect(reduce(bob, flow({ playerName: 'bob', open: false }))?.players['bob']?.flow).toBeNull();
    // A close of a player never seen, or of one with none open, or no one's: nothing.
    expect(reduce(s0, flow({ playerName: 'carol', open: false }))).toBe(s0);
    const idle = reduce(bob, flow({ playerName: 'bob', open: false }));
    expect(reduce(idle, flow({ playerName: 'bob', open: false }))).toBe(idle);
    expect(reduce(s0, flow({ playerName: '' }))).toBe(s0);
    expect(reduce(s0, flow({ open: 'yes', playerName: 'bob' }))).toBe(s0);
  });

  it('holds every command of the owner’s readiness while theirs is open, never another’s', () => {
    const r0 = LORE_READINESS.initial();
    const held = foldReadiness(r0, flow({ owner: true }));
    expect(LORE_READINESS.ready(held, T)['/lore']).toMatchObject({
      ready: false,
      why: 'the owner is in a /genera… flow',
    });
    expect(
      LORE_READINESS.ready(foldReadiness(held, flow({ owner: true, open: false })), T)['/lore']
    ).toMatchObject({
      ready: true,
    });
    expect(foldReadiness(r0, flow({ playerName: 'bob' }))).toBe(r0);
  });
});

describe('a player reference, as the reducer reads it (game-bots 0.67.0)', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const turnOf = (o: Record<string, unknown>): BusEvent =>
    ({
      type: 'loregame.playerTurn',
      t: T,
      chat: '-1001',
      owner: false,
      command: '/lore',
      outcome: { kind: 'nothing', bot: 'LoreGameBot', reason: 'lost' },
      message: '1',
      answer: '2',
      ...o,
    }) as unknown as BusEvent;

  it('keeps a player by their id alone, else their username alone', () => {
    const s = [
      turnOf({ player: { id: '2000' } }),
      turnOf({ player: { username: 'carol' } }),
    ].reduce(reduceState, initialState());
    expect(Object.keys(s.players)).toEqual(['2000', 'carol']);
    expect(stateSchema.safeParse(s).success).toBe(true);
  });

  it('refuses an event of the form before it, and a reference of both or neither', () => {
    const s = initialState();
    for (const old of [
      { playerName: 'bob', playerId: '2000' },
      { playerName: 'bob', playerId: null },
      { player: 'bob' },
      { player: { id: '2000', username: 'bob' } },
      { player: {} },
    ])
      expect(() => reduceState(s, turnOf(old))).toThrow();
    expect(() =>
      reduceState(s, {
        type: 'loregame.gift',
        t: T,
        chat: '-1001',
        player: { id: '2000' },
        owner: false,
        kind: 'coins',
        coins: 1,
        toName: 'carol',
        toId: null,
        toOwner: false,
      } as unknown as BusEvent)
    ).toThrow(/before game-bots 0.67.0/u);
  });

  it('swaps a username for its id where it is kept, a company page included', () => {
    let s = [
      turnOf({ player: { username: 'Dave' } }),
      {
        type: 'loregame.company',
        t: T,
        chat: '-1001',
        name: 'Pinco Spa',
        size: 2,
        max: 20,
        leader: { username: 'dave' },
        power: 9,
        members: [
          { player: { username: 'dave' }, faction: '😇', level: 1, power: 4 },
          { player: { id: '2000' }, faction: '😇', level: 1, power: 5 },
        ],
        value: 10,
        profile: null,
      } as unknown as BusEvent,
    ].reduce(reduceState, initialState());
    const page = () => Object.values(s.market.companies)[0]?.page;
    expect(page()?.leader).toEqual({ username: 'dave' });
    // An identity naming no one the state keeps changes nothing.
    const none = { type: IDENTIFIED_EVENT, t: T, id: '9', username: 'zed' } as unknown as BusEvent;
    expect(reduceState(s, none)).toBe(s);
    expect(reduceState(s, { type: IDENTIFIED_EVENT, t: T } as unknown as BusEvent)).toBe(s);
    s = reduceState(s, { type: IDENTIFIED_EVENT, t: T, id: '4000', username: 'DAVE' } as never);
    expect(Object.keys(s.players)).toEqual(['4000']);
    expect(page()?.leader).toEqual({ id: '4000' });
    expect(page()?.members.map((m) => m.player)).toEqual([{ id: '4000' }, { id: '2000' }]);
    // A rename of no previous username, or of none: nothing to move.
    const renamed = { type: 'loregame.renamed', t: T, playerId: '4000', previousName: null };
    expect(reduceState(s, { ...renamed, playerName: 'd' } as unknown as BusEvent)).toBe(s);
  });

  it('knows the owner by their id once told, their username moved to it', () => {
    const mine = (player: unknown): BusEvent => turnOf({ player, owner: true });
    let s = reduceState(initialState(), mine({ username: 'alice' }));
    expect(s.owner.player).toEqual({ username: 'alice' });
    expect(Object.keys(s.players)).toEqual(['alice']);
    // A username again, or none: as it was.
    expect(reduceState(s, mine({ username: 'alice' })).owner).toBe(s.owner);
    s = reduceState(s, mine({ id: '1000' }));
    expect(s.owner.player).toEqual({ id: '1000' });
    expect(Object.keys(s.players)).toEqual(['1000']);
    // Their username, after: still their id.
    s = reduceState(s, mine({ username: 'alice' }));
    expect(s.owner.player).toEqual({ id: '1000' });
    expect(Object.keys(s.players)).toEqual(['1000']);
    // An unknown owner's event: theirs, no reference.
    expect(reduceState(initialState(), mine(null)).owner.player).toBeNull();
  });
});

describe('an item a forwarded creation names (§6)', () => {
  const iso = new Date(T).toISOString();
  const forwarded = (fields: Record<string, unknown>): BusEvent =>
    ({ type: FORWARDED_EVENT, t: T, ...fields }) as unknown as BusEvent;

  it('is catalogued as forwarded, at the message’s time, unless listed; never discovered', () => {
    const s0 = initialState();
    const e = forwarded({ item: 'un vaso di coccio', rarity: 'B2', at: '2026-11-01T09:30:00Z' });
    const s1 = reduceState(s0, e);
    expect(s1.catalogue).toEqual({
      'un vaso di coccio': {
        rarity: 'B2',
        tags: [],
        first: '2026-11-01T09:30:00.000Z',
        via: 'forwarded',
        seen: null,
      },
    });
    expect(s1.discoveries).toBe(s0.discoveries);
    expect(announce(s0, s1, e)).toEqual([
      {
        type: 'itemsCatalogued',
        payload: {
          items: [
            { item: 'un vaso di coccio', rarity: 'B2', tags: [], via: 'forwarded', seen: null },
          ],
        },
      },
    ]);
    // Listed already: its entry stays, its rarity included; when it was made is kept, once.
    const again = forwarded({ item: 'un vaso di coccio', rarity: 'X', at: iso });
    const s2 = reduceState(s1, again);
    expect(s2).toEqual({ ...s1, names: { pairs: [], made: { 'un vaso di coccio': [iso] } } });
    expect(announce(s1, s2, again)).toEqual([]);
    for (const known of [again, e]) expect(reduceState(s2, known)).toBe(s2);
    // Not an item: nothing.
    for (const bad of [
      { item: '', rarity: 'B2', at: iso },
      { item: 'x', at: iso },
      { item: 'x', rarity: 'B2', at: 'ieri' },
    ])
      expect(reduceState(s0, forwarded(bad))).toBe(s0);
  });

  it('is seen by the game at its first sighting after, which no later one moves', () => {
    const vaso = 'un vaso di coccio';
    const at = '2026-11-01T09:30:00.000Z';
    const s1 = reduceState(initialState(), forwarded({ item: vaso, rarity: 'B1', at }));
    // Dropped as told: seen then, its rarity and tags as they were, its first and via kept.
    const s2 = reduceState(s1, gain(vaso));
    expect(s2.catalogue[vaso]).toEqual({
      rarity: 'B1',
      tags: [],
      first: at,
      via: 'forwarded',
      seen: iso,
    });
    expect(announce(s1, s2, gain(vaso)).filter((a) => a.type === 'itemsCatalogued')).toEqual([]);
    // Later: its rarity told otherwise, seen kept; told the same, nothing changes.
    const later = T + 60 * 60_000;
    const s3 = reduceState(
      s2,
      turn(
        { kind: 'gain', bot: 'LoreGameBot', item: vaso, rarity: 'R+', tags: [], sure: true },
        later
      )
    );
    expect(s3.catalogue[vaso]).toMatchObject({ rarity: 'R+', seen: iso });
    expect(
      reduceState(
        s3,
        turn(
          { kind: 'gain', bot: 'LoreGameBot', item: vaso, rarity: 'R+', tags: [], sure: true },
          later
        )
      ).catalogue
    ).toBe(s3.catalogue);
    // An item new, not forwarded: seen when first.
    expect(reduceState(initialState(), gain('una pigna')).catalogue['una pigna']).toEqual({
      rarity: 'B1',
      tags: [],
      first: iso,
      via: 'drop',
      seen: iso,
    });
  });
});

describe('the items an ingredient picker names', () => {
  const picker = (min: number, ...items: object[]): BusEvent =>
    ({
      type: 'loregame.ingredients',
      t: Date.parse('2026-11-06T12:00:00.000Z') + min * 60_000,
      chat: '-1001',
      items,
      message: '7',
    }) as unknown as BusEvent;
  const button = (item: string, rarity = '') => ({ item, rarity, tags: null });
  const seen = (min: number) => new Date(picker(min).t).toISOString();

  it('are catalogued, owned and discovered by no one', () => {
    const s = reduceState(initialState(), picker(0, button('una pigna'), button('un sasso', 'M2')));
    const entry = { tags: [], first: seen(0), via: 'recipe', seen: seen(0) };
    expect(s.catalogue).toEqual({
      'una pigna': { ...entry, rarity: '' },
      'un sasso': { ...entry, rarity: 'M2' },
    });
    const last_seen = { 'una pigna': seen(0), 'un sasso': seen(0) };
    expect(s).toEqual({ ...initialState(), catalogue: s.catalogue, last_seen });
    // One it cannot read changes nothing.
    expect(reduceState(s, picker(1, { item: 'un vaso' }))).toBe(s);
  });

  it('fill in a rarity not known, and never change one known, nor the tags', () => {
    const told = { item: 'una pigna', rarity: 'B1', tags: ['usabile'] };
    const start = reduceState(initialState(), picker(0, button('una pigna'), button('un vaso')));
    const filled = reduceState(start, picker(1, button('un vaso', 'L1')));
    expect(filled.catalogue['un vaso']).toMatchObject({ rarity: 'L1', tags: [], first: seen(0) });
    // Its text tells the rarity and the tags: taken as any sighting's.
    const s = reduceState(filled, picker(2, told));
    expect(s.catalogue['una pigna']).toMatchObject({ rarity: 'B1', tags: ['usabile'] });
    // Its button, under no filter or another code.
    const same = reduceState(s, picker(3, button('una pigna'), button('una pigna', 'M2')));
    expect(same.catalogue).toBe(s.catalogue);
    // Told with its tags alone, its rarity known by a filter later.
    const tagged = reduceState(
      initialState(),
      picker(0, { item: 'un vaso', rarity: '', tags: ['usabile'] })
    );
    expect(
      reduceState(tagged, picker(1, button('un vaso', 'B2'))).catalogue['un vaso']
    ).toMatchObject({ rarity: 'B2', tags: ['usabile'] });
  });
});

describe('the catalogue kept without when the game saw each item (catalogueSeen)', () => {
  const hour = (h: number) =>
    new Date(Date.parse('2026-11-01T00:00:00Z') + h * 3_600_000).toISOString();
  const entry = (via: string, first: string) => ({ rarity: 'B1', tags: [], first, via });
  const holding = (date: string | null): Holding => ({
    qty: 1,
    exact: true,
    date,
    via: 'listing',
    rarity: 'B1',
    tags: [],
  });

  it('sees an entry not forwarded at its first; a forwarded one at the earliest the state names it', () => {
    const base = initialState();
    const bob = initialPlayer(hour(0));
    const kept = {
      ...base,
      catalogue: {
        'una pigna': entry('drop', hour(1)),
        'un vaso': entry('forwarded', hour(2)),
        'una lampada': entry('forwarded', hour(2)),
        'un mestolo': entry('forwarded', hour(30)),
        'un ramo': entry('forwarded', hour(2)),
        'una rapa': entry('forwarded', hour(2)),
        'il brodo': entry('forwarded', hour(2)),
        'un sasso': entry('forwarded', hour(2)),
        'una spada': entry('forwarded', hour(2)),
        'un segreto': entry('forwarded', hour(2)),
        'un tappo': { ...entry('forwarded', hour(2)), seen: hour(9) },
      },
      discoveries: {
        items: {
          'un vaso': { at: hour(8), by: null, via: 'drop' as const, chat: null, message: null },
        },
        recipes: {
          zuppa: {
            at: hour(7),
            by: null,
            chat: null,
            message: null,
            recipe: 'La zuppa',
            item: 'una lampada',
            rarity: 'L1',
            story: null,
          },
        },
      },
      inventory: {
        held: 2,
        items: { 'un vaso': holding(hour(5)), 'un sasso': holding(null) },
        listed: null,
      },
      players: {
        bob: {
          ...bob,
          inventory: { held: 1, items: { 'una spada': holding(hour(4)) }, listed: null },
        },
      },
      shop: {
        ...base.shop,
        seen: {
          'un mestolo': {
            rarity: 'B1',
            tags: [],
            first: '2026-11-02',
            last: '2026-11-02',
            days: 1,
          },
        },
      },
      places: {
        B2: {
          name: 'Il Bosco',
          level: 3,
          items: [{ item: 'un ramo', rarity: 'B1', tags: [], level: null }],
          guardians: [],
          exits: [],
          as_of: hour(12),
          requirements_as_of: hour(11),
          media: [],
        },
      },
      recipes: {
        'La zuppa': {
          level: 1,
          ingredients: [{ item: 'una rapa', rarity: 'B1', tags: [] }],
          made: { item: 'il brodo', rarity: 'L1', tags: [] },
          as_of: hour(6),
        },
      },
    } as unknown as LoreState;
    expect(catalogueSeen(kept)).toEqual({
      'una pigna': { ...entry('drop', hour(1)), seen: hour(1) },
      // Its inventory's, before its discovery.
      'un vaso': { ...entry('forwarded', hour(2)), seen: hour(5) },
      // A recipe's discovery, the item it gave.
      'una lampada': { ...entry('forwarded', hour(2)), seen: hour(7) },
      // The shop's day, before its first: at its first.
      'un mestolo': { ...entry('forwarded', hour(30)), seen: hour(30) },
      'un ramo': { ...entry('forwarded', hour(2)), seen: hour(11) },
      'una rapa': { ...entry('forwarded', hour(2)), seen: hour(6) },
      'il brodo': { ...entry('forwarded', hour(2)), seen: hour(6) },
      // Held, no time told: at its first.
      'un sasso': { ...entry('forwarded', hour(2)), seen: hour(2) },
      'una spada': { ...entry('forwarded', hour(2)), seen: hour(4) },
      // Named nowhere else: not seen.
      'un segreto': { ...entry('forwarded', hour(2)), seen: null },
      // Given it already: kept.
      'un tappo': { ...entry('forwarded', hour(2)), seen: hour(9) },
    });
    // A state with no sections to name it: each forwarded one not seen.
    expect(catalogueSeen({ catalogue: kept.catalogue })).toMatchObject({
      'un vaso': { seen: null },
      'una pigna': { seen: hour(1) },
    });
    expect(catalogueSeen({})).toEqual({});
  });
});

describe('a bot account the game names', () => {
  const MIN = 60_000;
  const ev = (type: string, min: number, payload: Record<string, unknown>): BusEvent =>
    ({
      type: `loregame.${type}`,
      t: T + min * MIN,
      chat: '-1001',
      owner: false,
      ...payload,
    }) as unknown as BusEvent;
  /** @QuestBot learned: its id, and the usernames the state may keep it by. */
  const learned = (min: number, usernames = ['QuestBot']): BusEvent =>
    ({ type: BOT_EVENT, t: T + min * MIN, id: '5000', usernames }) as unknown as BusEvent;
  const listing = (min: number, player: string, items: string[]) =>
    ev('inventory', min, {
      player,
      filter: null,
      items: items.map((item) => ({ item, qty: 2, rarity: 'B1', tags: [], level: null })),
      cut: false,
      page: null,
      message: String(min),
    });
  const profile = (min: number, player: string) =>
    ev('profile', min, {
      player,
      company: null,
      level: 4,
      xp: 500,
      progress: null,
      alignment: 'Bene',
      episode: 100,
      recipes: 0,
      coins: 50,
      obsession: null,
      equipment: { armour: null, amulet: null, weapon: null },
      skills: {},
      effects: [],
      titles: [],
      location: { name: 'Altrove', code: 'M1' },
      unread: [],
    });
  const known = (): LoreState => reduce(initialState(), learned(0));

  it('makes no player of a gift’s receiver: the giver’s items and coins leave them alone', () => {
    let s = reduce(known(), listing(1, 'bob', ['un sasso']));
    s = reduce(
      s,
      ev('gift', 2, {
        player: 'bob',
        kind: 'item',
        to: 'questbot',
        toOwner: false,
        item: 'un sasso',
        qty: 1,
      })
    );
    expect(playerOf(s, 'bob')?.inventory.items['un sasso']).toMatchObject({ qty: 1 });
    s = reduce(
      s,
      ev('gift', 3, { player: 'bob', kind: 'coins', to: 'QuestBot', toOwner: false, coins: 5 })
    );
    expect(Object.keys(s.players)).toEqual(['bob']);
    // The giver's discovery and the catalogue's item stay.
    expect(s.catalogue['un sasso']).toBeDefined();
  });

  it('keeps what a bot’s profile, inventory and shop show, credited to no one', () => {
    let s = reduce(known(), profile(1, 'QuestBot'));
    s = reduce(s, listing(2, '5000', ['una pigna']));
    s = reduce(
      s,
      ev('shop', 3, {
        player: 'QuestBot',
        sagra: null,
        items: [{ item: 'una mela', rarity: 'B2', tags: [], price: 10, bought: true }],
        message: '3',
      })
    );
    expect(s.players).toEqual({});
    expect(s.shop.bought).toEqual({});
    expect(s.shop.items.map((i) => i.item)).toEqual(['una mela']);
    expect(Object.keys(s.catalogue).sort()).toEqual(['una mela', 'una pigna']);
    expect(s.discoveries.items['una pigna']).toMatchObject({ by: null, via: 'inventory' });
  });

  it('sweeps what it kept of a player once it learns they are a bot, and keeps the game’s data', () => {
    let s = [
      listing(1, 'QuestBot', ['una pigna']),
      ev('ban', 2, { player: 'questbot', until: T + 60 * MIN }),
      ev('generated', 3, {
        player: 'QuestBot',
        kind: 'guardian',
        name: 'un orso',
        code: 'M1',
        gained: null,
        reward: 0,
        cost: 0,
        removed: null,
        text: null,
        answer: '3',
      }),
      listing(4, 'bob', ['un sasso']),
    ].reduce(reduce, initialState());
    // The ban's username, in another case, finds the player kept already.
    expect(peopleKept(s).sort()).toEqual(['QuestBot', 'bob']);
    expect(Object.keys(s.bans)).toEqual(['QuestBot']);
    s = reduce(s, learned(5));
    expect(Object.keys(s.players)).toEqual(['bob']);
    expect(s.bans).toEqual({});
    expect(s.discoveries.items['una pigna']).toMatchObject({ by: null });
    expect(Object.values(s.creations)).toMatchObject([
      { kind: 'guardian', name: 'un orso', author: { player: null } },
    ]);
    expect(s.catalogue['una pigna']).toBeDefined();
    expect(s.bots).toEqual({
      '5000': { usernames: ['QuestBot'], since: new Date(T + 5 * MIN).toISOString() },
    });
    expect(peopleKept(s)).toEqual(['bob']);
    // Learned again: nothing changes; a username new to it is added, from the first time on.
    expect(reduce(s, learned(6))).toBe(s);
    const renamed = reduce(s, learned(7, ['questbot', 'QuestBot2']));
    expect(renamed.bots['5000']).toEqual({
      usernames: ['QuestBot', 'QuestBot2'],
      since: new Date(T + 5 * MIN).toISOString(),
    });
    expect(reduce(s, { ...learned(8), id: 'QuestBot' } as BusEvent)).toBe(s);
  });

  it('keeps a company page as the game shows it, and never sweeps the owner', () => {
    const page = ev('company', 1, {
      name: 'Pinco Spa',
      size: 2,
      max: 20,
      leader: 'bob',
      power: 9,
      members: [
        { player: 'bob', faction: '😇', level: 1, power: 4 },
        { player: 'QuestBot', faction: '😇', level: 1, power: 5 },
      ],
      value: 10,
      profile: null,
    });
    const s = reduce(known(), page);
    expect(JSON.stringify(s.market.companies)).toContain('QuestBot');
    const mine = reduce(initialState(), { ...listing(1, 'alice', ['un sasso']), owner: true });
    expect(
      reduce(mine, { ...learned(2), id: '1000', usernames: ['alice'] } as BusEvent).owner
    ).toEqual(mine.owner);
    expect(reduce(mine, learned(2, ['alice'])).players).toEqual(mine.players);
  });
});
