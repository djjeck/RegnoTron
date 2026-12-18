import { type BusEvent } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import {
  type Bestiary,
  bestiarySince,
  forwardedGuardianOf,
  type Guardian,
  guardianSightingOf,
  guardiansOf,
  type MadeGuardian,
  pictureOf,
  pictureSourceOf,
  type Sighting,
  sightingsInLog,
  withForwardedGuardian,
  withGuardianMedia,
  withSighting,
} from './bestiary.ts';
import { type MediaEntry } from './media.ts';

// Invented guardians and players; the bot's own words are the game's.
const T = Date.parse('2026-11-20T12:00:00Z');
const iso = (t: number): string => new Date(t).toISOString();
const MIN = 60_000;
const GINO = 'Gino il Rospo 🐸';

/** A player's turn that fought `enemy`, as the parser publishes it. */
const fought = (enemy: string, level: number, t = T, answer: string | null = '70'): BusEvent => ({
  type: 'loregame.playerTurn',
  t,
  chat: '-1001',
  player: { username: 'bob' },
  owner: false,
  command: '/lore',
  outcome: {
    kind: 'gain',
    bot: 'LoreGameBot',
    fight: { enemy: { name: enemy, level }, result: 'won', player: { name: 'Bob', level: 7 } },
  },
  message: '69',
  answer,
});
/** A guardian made, as the parser publishes it. */
const made = (name: string, o: Record<string, unknown> = {}): BusEvent => ({
  type: 'loregame.generated',
  t: T,
  chat: '-1001',
  player: { id: '1001' },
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
});
/** The guardian `name` of `b`, which a test expects there. */
const of = (b: Bestiary, name: string): Guardian => {
  const g = b[name];
  if (g === undefined) throw new Error(`no ${name}`);
  return g;
};
/** The guardian `e` shows, which a test expects it to. */
const seen = (e: BusEvent): Sighting => {
  const s = guardianSightingOf(e);
  if (s === undefined) throw new Error(`no guardian in ${e.type}`);
  return s;
};
const image = (n: number, at: number, via: MediaEntry['source']['via'] = 'turn'): MediaEntry => ({
  id: `sha256:${String(n).repeat(64).slice(0, 64)}`,
  kind: 'image',
  mime: 'image/jpeg',
  source: { chat: '-1001', message: String(n), via, at: iso(at) },
});

describe('a guardian seen', () => {
  it('fought, by the enemy its fight line names, and made, by its outcome', () => {
    expect(guardianSightingOf(fought(GINO, 4))).toEqual({
      name: GINO,
      level: 4,
      via: 'fight',
      chat: '-1001',
      message: '70',
      at: iso(T),
    });
    expect(guardianSightingOf(fought(GINO, 4, T, null))).toMatchObject({ message: null });
    expect(guardianSightingOf(made(GINO, { confirmation: '58' }))).toEqual({
      name: GINO,
      level: 3,
      via: 'made',
      chat: '-1001',
      message: '58',
      at: iso(T),
    });
    // Made before 0.68.0 (no confirmation), or a level not told so: none of either.
    expect(guardianSightingOf(made(GINO, { code: null }))).toMatchObject({
      level: null,
      message: null,
    });
    // A turn with no fight, another kind made, another event: no guardian.
    const quiet = { ...fought(GINO, 4), outcome: { kind: 'gain', bot: 'LoreGameBot' } };
    expect(guardianSightingOf(quiet)).toBeUndefined();
    expect(guardianSightingOf(made('una pigna', { kind: 'item' }))).toBeUndefined();
    expect(guardianSightingOf({ type: 'loregame.turn', t: T })).toBeUndefined();
  });

  it('keeps its latest level, its first sighting, and its latest confirmation and fight', () => {
    const s = (o: Partial<Sighting>): Sighting => ({
      name: GINO,
      level: 3,
      via: 'fight',
      chat: '-1001',
      message: '70',
      at: iso(T),
      ...o,
    });
    let b = withSighting({}, s({ via: 'made', message: '58' }));
    expect(b[GINO]).toEqual({
      level: 3,
      as_of: iso(T),
      first: iso(T),
      confirmation: { chat: '-1001', message: '58', at: iso(T) },
      fought: null,
      media: [],
    });
    // The same again: the same section.
    expect(withSighting(b, s({ via: 'made', message: '58' }))).toBe(b);
    b = withSighting(b, s({ level: 4, message: '80', at: iso(T + 10 * MIN) }));
    // An older fight, at another level: neither its level nor its answer, but its time.
    b = withSighting(b, s({ level: 2, message: '40', at: iso(T - 10 * MIN) }));
    expect(b[GINO]).toMatchObject({
      level: 4,
      as_of: iso(T + 10 * MIN),
      first: iso(T - 10 * MIN),
      fought: { message: '80', at: iso(T + 10 * MIN) },
    });
    // A fight with no answer known, nor a level: its time alone.
    const before = b;
    b = withSighting(b, s({ level: null, message: null, at: iso(T + 20 * MIN) }));
    expect(b).toBe(before);
    // Named by players: an own property whatever the name.
    const proto = withSighting({}, s({ name: '__proto__' }));
    expect(Object.keys(proto)).toEqual(['__proto__']);
    expect(Object.hasOwn(proto, '__proto__')).toBe(true);
  });

  it('keeps its pictures, newest last, the latest image its picture', () => {
    const one = image(1, T);
    let b = withGuardianMedia({}, GINO, { ...one, id: null, kind: 'unknown' });
    expect(pictureOf(of(b, GINO))).toBeNull();
    b = withGuardianMedia(b, GINO, one);
    expect(withGuardianMedia(b, GINO, one)).toBe(b);
    b = withGuardianMedia(b, GINO, image(2, T + MIN));
    expect(pictureOf(of(b, GINO))).toMatchObject({ source: { message: '2' } });
    expect(b[GINO]?.media).toHaveLength(3);
  });

  it('fetches its picture from its confirmation first, else its latest fight', () => {
    const fight = withSighting({}, seen(fought(GINO, 4)));
    expect(pictureSourceOf(of(fight, GINO))).toEqual({
      chat: '-1001',
      message: '70',
      at: iso(T),
      via: 'turn',
    });
    const both = withSighting(fight, seen(made(GINO, { confirmation: '58' })));
    expect(pictureSourceOf(of(both, GINO))).toMatchObject({ message: '58', via: 'confirmation' });
    const none = withSighting({}, seen(fought(GINO, 4, T, null)));
    expect(pictureSourceOf(of(none, GINO))).toBeNull();
  });

  it('drops at a new start those seen only before it', () => {
    let b = withSighting({}, seen(fought(GINO, 4, T - 60 * MIN)));
    b = withSighting(b, seen(fought('Rino 🦏', 5, T + MIN)));
    expect(bestiarySince(b, null)).toBe(b);
    expect(bestiarySince(b, iso(T - 2 * 60 * MIN))).toBe(b);
    expect(Object.keys(bestiarySince(b, iso(T)))).toEqual(['Rino 🦏']);
  });
});

describe('the backfill from the event log', () => {
  /** A guardian's flow closed at its confirmation, as the parser publishes it (0.66.0). */
  const confirmed = (message: string, t: number, o: Record<string, unknown> = {}): BusEvent => ({
    type: 'loregame.flow',
    t,
    chat: '-1001',
    player: { id: '1001' },
    owner: false,
    open: false,
    flow: 'guardian',
    step: 'confirmation',
    message,
    ...o,
  });

  it('reads the fights and the guardians made, each its confirmation by its flow', () => {
    const entries: BusEvent[] = [
      fought(GINO, 4, T + 30 * MIN, '90'),
      // Another player's, another chat's, another flow's, one closed otherwise: none of Gino's.
      confirmed('51', T - 3 * MIN, { player: { id: '1002' } }),
      confirmed('52', T - 2 * MIN, { chat: '@LoreGameBot' }),
      confirmed('53', T - 2 * MIN, { flow: 'season' }),
      confirmed('54', T - 2 * MIN, { step: 'cancel' }),
      // Too long before.
      confirmed('50', T - 16 * MIN),
      // The latest within the wait.
      confirmed('55', T - 5 * MIN),
      confirmed('56', T - MIN),
      made(GINO),
      // Made since 0.68.0: its own confirmation.
      made('Rino 🦏', { t: T + MIN, confirmation: '61' }),
      // A flow given once: a second guardian made then has none.
      made('Lia 🦎', { t: T + 2 * MIN }),
      { type: 'loregame.turn', t: T },
    ];
    expect(sightingsInLog(entries)).toEqual([
      { name: GINO, level: 3, via: 'made', chat: '-1001', message: '56', at: iso(T) },
      { name: 'Rino 🦏', level: 3, via: 'made', chat: '-1001', message: '61', at: iso(T + MIN) },
      { name: 'Lia 🦎', level: 3, via: 'made', chat: '-1001', message: null, at: iso(T + 2 * MIN) },
      { name: GINO, level: 4, via: 'fight', chat: '-1001', message: '90', at: iso(T + 30 * MIN) },
    ]);
  });

  it('gives a flow to one guardian only', () => {
    const entries = [confirmed('56', T - MIN), made(GINO), made('Lia 🦎', { t: T + MIN })];
    expect(sightingsInLog(entries).map((s) => s.message)).toEqual(['56', null]);
  });
});

describe('the guardians, as read', () => {
  const creation = (name: string, o: Partial<MadeGuardian> = {}): MadeGuardian => ({
    id: `-1001/${name.length}`,
    name,
    code: 'L3',
    at: iso(T),
    author: { player: { id: '1001' } },
    ...o,
  });

  it('each one seen or made, with its author and picture, the earliest first', () => {
    let b = withSighting({}, seen(fought(GINO, 4, T + 10 * MIN)));
    b = withSighting(b, seen(fought('Rino 🦏', 6, T - 10 * MIN)));
    b = withGuardianMedia(b, GINO, image(1, T + 10 * MIN));
    const gino = creation(GINO);
    const lia = creation('Lia 🦎', {
      at: iso(T + 20 * MIN),
      author: { player: { username: 'carol' } },
    });
    // A second creation of a name: the season's earliest is the one meant.
    const again = creation(GINO, { id: '-1001/99', at: iso(T + 30 * MIN) });
    const all = guardiansOf(b, [gino, lia, again, creation('x', { name: null })]);
    expect(all.map((g) => [g.name, g.level, g.author, g.creation])).toEqual([
      ['Rino 🦏', 6, null, null],
      [GINO, 4, { id: '1001' }, gino.id],
      ['Lia 🦎', 3, { username: 'carol' }, lia.id],
    ]);
    expect(all[1]).toMatchObject({
      first: iso(T),
      picture: { source: { message: '1' } },
      fought: { message: '70' },
      confirmation: null,
    });
    expect(all[2]).toMatchObject({ first: iso(T + 20 * MIN), picture: null, media: [] });
    // By name, and by author.
    expect(guardiansOf(b, [gino, lia], { name: 'Lia 🦎' }).map((g) => g.name)).toEqual(['Lia 🦎']);
    expect(guardiansOf(b, [gino, lia], { name: 'nessuno' })).toEqual([]);
    expect(
      guardiansOf(b, [gino, lia], { authored: [lia, creation('y', { name: null })] }).map(
        (g) => g.name
      )
    ).toEqual(['Lia 🦎']);
    expect(guardiansOf(b, [gino, lia], { authored: [] })).toEqual([]);
  });
});

describe('a guardian a forwarded creation names', () => {
  /** Its photo's entry, as the state keeps one given with it. */
  const given = (n: number, at: number): MediaEntry => ({
    ...image(n, at, 'forwarded'),
    source: { chat: '', message: '', via: 'forwarded', at: iso(at) },
  });
  const forwarded = (o: Record<string, unknown>): BusEvent =>
    ({ type: 'loregame.guardianForwarded', t: T, ...o }) as unknown as BusEvent;

  it('is read from its event: its level a number, its time ISO; none if not one', () => {
    expect(forwardedGuardianOf(forwarded({ name: GINO, level: 'L3', at: '2026-11-20' }))).toEqual({
      name: GINO,
      level: 3,
      at: '2026-11-20T00:00:00.000Z',
    });
    const media = given(1, T);
    expect(forwardedGuardianOf(forwarded({ name: GINO, level: 'L12', at: iso(T), media }))).toEqual(
      { name: GINO, level: 12, at: iso(T), media }
    );
    for (const bad of [
      { name: '', level: 'L3', at: iso(T) },
      { name: GINO, level: '3', at: iso(T) },
      { name: GINO, level: 'L3', at: 'ieri' },
    ])
      expect(forwardedGuardianOf(forwarded(bad))).toBeUndefined();
  });

  it('is added if new; a known one keeps its level and times, and is given a picture it lacks', () => {
    const one = given(1, T - 60 * MIN);
    let b = withForwardedGuardian({}, { name: GINO, level: 3, at: iso(T - 60 * MIN), media: one });
    expect(b[GINO]).toEqual({
      level: 3,
      as_of: iso(T - 60 * MIN),
      first: iso(T - 60 * MIN),
      confirmation: null,
      fought: null,
      media: [one],
    });
    // Pictured already: the same section, whatever picture or level it is told.
    expect(withForwardedGuardian(b, { name: GINO, level: 5, at: iso(T), media: given(2, T) })).toBe(
      b
    );
    // Fought, its picture not fetched: its level and times stay, the picture given is its.
    b = withSighting({}, seen(fought('Rino 🦏', 6, T)));
    b = withGuardianMedia(b, 'Rino 🦏', { ...image(9, T), id: null, kind: 'unknown' });
    const two = given(2, T - 10 * MIN);
    const rino = { name: 'Rino 🦏', level: 4, at: iso(T - 10 * MIN) };
    expect(withForwardedGuardian(b, rino)).toBe(b);
    b = withForwardedGuardian(b, { ...rino, media: two });
    expect(b['Rino 🦏']).toMatchObject({ level: 6, as_of: iso(T), first: iso(T) });
    expect(pictureOf(of(b, 'Rino 🦏'))).toEqual(two);
    // Known with no level told: given this one, as of the message's time.
    const unknown = withGuardianMedia({}, GINO, { ...image(9, T), id: null, kind: 'unknown' });
    const levelled = withForwardedGuardian(unknown, { name: GINO, level: 3, at: iso(T - MIN) });
    expect(levelled[GINO]).toMatchObject({ level: 3, as_of: iso(T - MIN), first: iso(T) });
    // Named by players: an own property whatever the name.
    const proto = withForwardedGuardian({}, { name: '__proto__', level: 1, at: iso(T) });
    expect(Object.hasOwn(proto, '__proto__')).toBe(true);
  });
});
