/** The complete looks at the ingredient menu, over the reducer: what each tells of the catalogue. */
import { type BusEvent } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import { announce, reduce as reduceOne } from '#test/refs.ts';
import { likeness, lookText, type MissingStatus } from './looks.ts';
import {
  catalogueNow,
  holdsUnreadLook,
  initialState,
  itemNamesOf,
  latestFound,
  type LoreState,
  menuLooksOf,
  MENUS_LOG_EVENT,
  menusInLog,
  missingAnswersOf,
  missingItemsOf,
  missingRefused,
  namesRefused,
  stateSchema,
} from './loregame-state.ts';

/** The reducer, its states frozen: a change in place throws. */
function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreeze(x);
  }
  return v;
}
const reduce = (s: LoreState, e: BusEvent): LoreState => deepFreeze(reduceOne(deepFreeze(s), e));

const T = Date.parse('2026-11-06T12:00:00Z');
const HOUR = 3_600_000;
const GROUP = '-1001';
const iso = (h: number): string => new Date(T + h * HOUR).toISOString();
let ids = 0;
const event = (type: string, h: number, fields: Record<string, unknown>): BusEvent =>
  ({ type: `loregame.${type}`, t: T + h * HOUR, chat: GROUP, ...fields }) as unknown as BusEvent;

/** Each of `items` named by the bot at `h`, in an inventory: `<item> [<rarity>][ [<tag>]]`. */
const names = (h: number, ...items: string[]): BusEvent =>
  event('inventory', h, {
    player: 'bob',
    owner: false,
    filter: 'x',
    items: items.map((i) => {
      const [, item, rarity, tag] = /^(.+?) \[(\w+)\](?: \[(.+)\])?$/su.exec(i) as string[];
      return { item, rarity, tags: tag === undefined ? [] : [tag], level: null, qty: 1 };
    }),
    cut: false,
    page: null,
    message: `${(ids += 1)}`,
  });
interface Menu {
  message?: string;
  chat?: string;
  /** When it was first sent, if not at the page. */
  sent?: number;
  filter?: string;
  selected?: number;
  cut?: string[];
  playback?: true;
}
/** Page `n` of `of` of a menu, seen at `h`: its items, each with its rarity, `B1` if not told. */
const page = (h: number, [n, of]: [number, number], items: string[], m: Menu = {}): BusEvent =>
  event('ingredients', h, {
    chat: m.chat ?? GROUP,
    message: m.message ?? '900',
    items: items.map((i) => {
      const [, item, rarity] = /^(.+?)(?: \[(\w*)\])?$/su.exec(i) as string[];
      return { item, rarity: rarity ?? 'B1', tags: null };
    }),
    page: {
      number: n,
      of,
      filter: m.filter ?? 'Nessuno',
      selected: m.selected ?? 0,
      cut: m.cut ?? [],
    },
    ...(m.sent === undefined ? {} : { edited: true, sent: T + m.sent * HOUR }),
    ...(m.playback === undefined ? {} : { playback: true }),
  });
const answers = (h: number, item: string, answer: MissingStatus, s: LoreState): BusEvent => {
  const m = missingItemsOf(s, { item })[0];
  if (m === undefined) throw new Error(`${item} is not missing`);
  return event('missing', h, { item, answer, rarity: m.rarity, first: m.first, last: m.last });
};
const links = (h: number, old: string, name: string, answer = 'same') =>
  event('names', h, { old, new: name, answer });
const made = (h: number, fields: Record<string, unknown>) =>
  event('generated', h, {
    player: 'bob',
    owner: false,
    kind: 'item',
    name: null,
    code: 'B1',
    gained: null,
    reward: 0,
    cost: 0,
    removed: null,
    text: null,
    answer: `${(ids += 1)}`,
    ...fields,
  });

const from = (s: LoreState, ...events: BusEvent[]): LoreState => events.reduce(reduce, s);
const run = (...events: BusEvent[]): LoreState => from(initialState(), ...events);
const missing = (s: LoreState, status?: MissingStatus): string[] =>
  missingItemsOf(s, status === undefined ? {} : { status }).map((m) => m.item);
const told = (before: LoreState, e: BusEvent) => announce(before, reduce(before, e), e);
const unknown = (s: LoreState): string[] => menuLooksOf(s).unknown.map((u) => u.label);

const KNOWN = names(0, 'un vaso [B1]', 'un sasso [B1]', 'una lampada [B1]');

describe('a complete look at the ingredient menu', () => {
  it('finds missing what it should list and does not, whatever order its pages came in', () => {
    const before = run(
      KNOWN,
      page(1, [3, 3], ['un fiore']),
      page(1.1, [1, 3], ['un vaso'], { sent: 1 })
    );
    expect(missing(before)).toEqual([]);
    expect(menuLooksOf(before)).toEqual({ coverage: [], unknown: [] });
    const s = from(before, page(1.2, [2, 3], ['un sasso'], { sent: 1 }));
    const look = { sent: iso(1), at: iso(1.2), chat: GROUP, message: '900', rarity: null };
    expect(missingItemsOf(s)).toEqual([
      {
        item: 'una lampada',
        rarity: 'B1',
        status: 'open',
        at: iso(1.2),
        raised: iso(1.2),
        first: look,
        last: look,
        seen: { first: iso(0), last: iso(0) },
        candidates: [
          { item: 'un fiore', first: iso(1), likeness: expect.any(Number) as number, made: false },
        ],
      },
    ]);
    expect(menuLooksOf(s).coverage).toEqual([{ rarity: 'B1', look, listed: 3 }]);
    expect(stateSchema.safeParse(s).success).toBe(true);
    // Nothing else of the item changed.
    expect(s.catalogue).toEqual(before.catalogue);
    expect(s.names).toEqual(before.names);
  });

  it('is of one message, one filter and one count of pages, with nothing selected', () => {
    const half = run(KNOWN, page(1, [1, 2], ['un vaso']));
    for (const other of [
      page(1, [2, 2], ['un sasso'], { message: '901' }),
      page(1, [2, 2], ['un sasso'], { chat: '-1002' }),
      page(1, [2, 2], ['un sasso'], { filter: 'Il Bosco Inventato [B1]' }),
      page(1, [2, 3], ['un sasso']),
      page(1, [2, 2], ['un sasso'], { selected: 1 }),
      page(1, [1, 2], ['un vaso']),
    ])
      expect(menuLooksOf(from(half, other)).coverage).toEqual([]);
    // Something selected, then no more: its pages seen before stand.
    const back = from(
      half,
      page(1.1, [1, 2], ['un vaso'], { selected: 1, sent: 1 }),
      page(1.2, [2, 2], ['un sasso'], { sent: 1 })
    );
    expect(missing(back)).toEqual(['una lampada']);
    // Its filter names no one rarity: of none.
    expect(
      run(KNOWN, page(1, [1, 1], ['un vaso'], { filter: 'Il Male 👿' })).looks
    ).toBeUndefined();
  });

  it('starts again where a page changed meanwhile', () => {
    const s = run(
      KNOWN,
      page(1, [1, 2], ['un vaso', 'un sasso']),
      page(1.1, [1, 2], ['un sasso', 'una lampada'], { sent: 1 }),
      page(1.2, [2, 2], ['un fiore'], { sent: 1 })
    );
    // The one it listed once is not missing: the menu itself named it.
    expect(missing(s)).toEqual([]);
    expect(menuLooksOf(s).coverage).toMatchObject([{ listed: 3 }]);
    const moved = run(
      KNOWN,
      page(1, [1, 3], ['un vaso']),
      page(1, [2, 3], ['un sasso']),
      page(1.1, [1, 3], ['un fiore'], { sent: 1 }),
      page(1.2, [3, 3], ['una rapa'], { sent: 1 })
    );
    expect(menuLooksOf(moved).coverage).toEqual([]);
  });

  it('follows two players’ menus at once, each its own, and forgets those left long ago', () => {
    const s = run(
      KNOWN,
      page(1, [1, 2], ['un vaso']),
      page(1.1, [1, 2], ['un vaso'], { message: '901', chat: '-1002' }),
      page(1.2, [2, 2], ['un sasso'], { sent: 1 }),
      page(1.3, [2, 2], ['una lampada'], { message: '901', chat: '-1002', sent: 1.1 })
    );
    // The first missed the lamp, which the second, sent after it, lists; it missed the stone.
    expect(missing(s)).toEqual(['un sasso']);
    expect(s.looks?.open).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) =>
      page(1, [1, 2], ['un vaso'], { message: `${i}` })
    );
    const kept = run(KNOWN, ...many);
    expect(kept.looks?.open).toHaveLength(8);
    expect(
      menuLooksOf(from(kept, page(2, [2, 2], [], { message: '0', sent: 1 }))).coverage
    ).toEqual([]);
  });

  it('speaks only of the rarities it lists, or of its filter’s if it lists any', () => {
    const all = names(0, 'un vaso [B1]', 'un pesce [M2]', 'una torta [L2]', 'un sasso [B1]');
    const plain = run(all, page(1, [1, 1], ['un vaso']));
    expect(missing(plain)).toEqual(['un sasso']);
    const filter = 'Il Lago Inventato ⛅️ [M2]';
    expect(missing(run(all, page(1, [1, 1], ['una carpa [M2]'], { filter })))).toEqual([
      'un pesce',
    ]);
    expect(missing(run(all, page(1, [1, 1], [], { filter })))).toEqual([]);
    // Names cut short are of the filter's rarity: it lists some.
    const cut = run(all, page(1, [1, 1], [], { filter, cut: ['una lunga carpa che'] }));
    expect(missing(cut)).toEqual(['un pesce']);
    expect(menuLooksOf(cut).coverage).toMatchObject([{ rarity: 'M2', listed: 1 }]);
    // A label that tells no rarity is of its catalogued one.
    expect(missing(run(all, page(1, [1, 1], ['un vaso []'])))).toEqual(['un sasso']);
  });

  it('never speaks of a special rarity: the menu lists players’ items of it, not the game’s', () => {
    const own = names(
      0,
      'un vaso [B1]',
      'un sasso [B1]',
      'un cappello [X]',
      'un generatore finto [X]',
      'un uovo [R]'
    );
    for (const filter of ['Nessuno', 'Una cosa [B1]']) {
      const s = run(
        own,
        page(1, [1, 1], ['un vaso', 'un cappello [X]', 'un piatto [R]'], { filter })
      );
      expect(missing(s)).toEqual(['un sasso']);
      expect(menuLooksOf(s).coverage).toMatchObject([{ rarity: 'B1', listed: 1 }]);
      expect(Object.keys(s.looks?.coverage ?? {})).toEqual(['B1']);
    }
    const pair = run(
      names(0, 'la Torta [X]'),
      names(2, 'la torta [X]'),
      page(3, [1, 1], ['la torta [X]'])
    );
    expect(itemNamesOf(pair)).toMatchObject([{ status: 'open' }]);
    expect(pair.names.pairs[0]).not.toHaveProperty('look');
  });

  it('reads none of those a state kept by 0.87.4 holds, but what the owner answered', () => {
    const s = run(
      names(
        0,
        'un vaso [B1]',
        'un sasso [B1]',
        'un finto [X]',
        'un falso [X]',
        'un dono [X]',
        'la Torta [X]'
      ),
      names(0.5, 'la torta [X]'),
      page(1, [1, 1], ['un vaso'])
    );
    const question = s.looks?.missing['un sasso'];
    const look = s.looks?.latest;
    if (s.looks === undefined || question === undefined || look == null) throw new Error('no look');
    const at = iso(2);
    const held: LoreState = {
      ...s,
      names: { ...s.names, pairs: s.names.pairs.map((p) => ({ ...p, look })) },
      looks: {
        ...s.looks,
        coverage: { ...s.looks.coverage, X: { look, listed: 2 } },
        missing: {
          ...s.looks.missing,
          'un finto': { ...question, item: 'un finto', rarity: 'X' },
          'un falso': { ...question, item: 'un falso', rarity: 'X', status: 'removed', at },
          'un dono': { ...question, item: 'un dono', rarity: 'X', status: 'exists', at },
        },
      },
    };
    expect(stateSchema.safeParse(held).success).toBe(true);
    expect(missing(held)).toEqual(['un sasso', 'un falso']);
    expect(missing(held, 'exists')).toEqual(['un dono']);
    expect(menuLooksOf(held).coverage.map((c) => c.rarity)).toEqual(['B1']);
    expect(itemNamesOf(held)[0]).not.toHaveProperty('look');
    expect(latestFound(held)).toMatchObject({ items: [{ item: 'un sasso' }] });
    expect(missingRefused(held, { item: 'un finto', answer: 'removed' })).toContain(
      'no complete look'
    );
    // Named again, it is no news; and the owner may undo an answer.
    expect(told(held, names(3, 'un finto [X]'))).toEqual([]);
    const undone = answers(3, 'un falso', 'open', held);
    expect(told(held, undone)).toMatchObject([
      { payload: { item: 'un falso', before: 'removed' } },
    ]);
    expect(missing(from(held, undone), 'open')).toEqual(['un sasso', 'un falso']);
  });

  it('misses no equipment, nor an item only forwarded, which may be some', () => {
    const s = run(
      KNOWN,
      names(0, 'una spada [B1] [equipaggiabile 🗡]', 'uno scudo [B1]'),
      made(0, { kind: 'equipment', name: 'uno scudo' }),
      event('forwarded', 0, { item: 'un flauto', rarity: 'B1', at: iso(-5) }),
      page(1, [1, 1], ['un vaso', 'un sasso'])
    );
    expect(missing(s)).toEqual(['una lampada']);
  });

  it('misses nothing the bot named, or that was made, since its menu was sent', () => {
    const half = run(KNOWN, page(1, [1, 2], ['un vaso']));
    const rest = page(2, [2, 2], ['un sasso'], { sent: 1 });
    expect(missing(from(half, rest))).toEqual(['una lampada']);
    expect(missing(from(half, names(1.5, 'una lampada [B1]'), rest))).toEqual([]);
    const anew = from(half, made(1.5, { name: 'un flauto' }), rest);
    expect(missing(anew)).toEqual(['una lampada']);
  });

  it('misses no item a label cut short could be, and tells of one no item explains', () => {
    const long = 'una scala che sale e poi scende e poi risale fino al tetto';
    const other = 'una scala che sale e poi scende e poi risale fino in cima';
    const all = names(
      0,
      `${long} [B1]`,
      `${other} [B1]`,
      'un vaso [B1]',
      'un sasso [B1] [usabile]'
    );
    // Either of the two: neither is missing.
    const either = run(
      all,
      page(1, [1, 1], ['un vaso'], { cut: [long.slice(0, 50), 'un sasso [B1] [us'] })
    );
    expect(missing(either)).toEqual([]);
    expect(unknown(either)).toEqual([]);
    const one = run(all, page(1, [1, 1], ['un vaso', 'un sasso'], { cut: [long.slice(0, 56)] }));
    expect(missing(one)).toEqual([other]);
    // A name that only begins another's is not it.
    const short = run(
      names(0, 'una scala [B1]'),
      KNOWN,
      page(1, [1, 1], ['un vaso', 'un sasso', 'una lampada'], { cut: [long.slice(0, 50)] })
    );
    expect(missing(short)).toEqual(['una scala']);
    expect(menuLooksOf(short).unknown).toEqual([
      { label: long.slice(0, 50), rarity: '', look: short.looks?.latest },
    ]);
    // Selected, it is read whole: explained.
    expect(unknown(from(short, page(1.1, [1, 1], [long], { selected: 1, sent: 1 })))).toEqual([]);
    // A later look that lists it no more forgets it; one of another filter does not.
    const filter = '[L1] ⚒️';
    expect(
      unknown(from(short, page(2, [1, 1], ['un chiodo [L1]'], { message: '901', filter })))
    ).toHaveLength(1);
    expect(unknown(from(short, page(2, [1, 1], ['un vaso'], { message: '901' })))).toEqual([]);
  });

  it('is found under any name an item had, by the owner’s links', () => {
    const s = run(KNOWN, names(1, 'un vasetto [B1]'), links(2, 'un vaso', 'un vasetto'));
    // The older name alone listed: the item is there.
    expect(missing(from(s, page(3, [1, 1], ['un vaso'])))).toEqual(['un sasso', 'una lampada']);
    const gone = from(s, page(3, [1, 1], ['un sasso', 'una lampada']));
    expect(missing(gone)).toEqual(['un vasetto']);
    expect(missingItemsOf(gone)[0]?.seen).toEqual({ first: iso(0), last: iso(1) });
    expect(missing(from(gone, names(4, 'un vaso [B1]')))).toEqual([]);
  });

  it('reads names a player made of anything', () => {
    const s = run(
      KNOWN,
      names(0, '__proto__ [B1]'),
      page(1, [1, 1], ['un vaso', 'un sasso', 'una lampada'])
    );
    expect(missing(s)).toEqual(['__proto__']);
    const gone = from(s, answers(2, '__proto__', 'removed', s));
    expect(Object.entries(catalogueNow(gone)).find(([k]) => k === '__proto__')?.[1].removed).toBe(
      iso(2)
    );
    expect(missing(from(gone, names(3, '__proto__ [B1]')))).toEqual([]);
  });
});

describe('a pair of names a complete look tells apart no more', () => {
  const OLD = 'la torta di @alice';
  const NEW = 'la torta di alice';
  const pair = (s: LoreState) => itemNamesOf(s)[0];
  const raised = () => run(names(0, `${OLD} [B1]`), names(24, `${NEW} [B1]`));

  it('is noted where it lists the newer name and not the older, and stays open', () => {
    const before = raised();
    const s = from(before, page(30, [1, 1], [NEW]));
    expect(pair(s)).toMatchObject({ status: 'open', look: { at: iso(30), chat: GROUP } });
    expect(pair(before)).not.toHaveProperty('look');
    expect(missingItemsOf(s)).toMatchObject([{ item: OLD, candidates: [{ item: NEW }] }]);
    // The owner says so: missing no more.
    const same = from(s, links(31, OLD, NEW));
    expect(missing(same)).toEqual([]);
    expect(pair(same)).toMatchObject({ status: 'same', look: { at: iso(30) } });
    // Undone, it is again.
    expect(missing(from(same, links(32, OLD, NEW, 'open')))).toEqual([OLD]);
    // A later look: the note is its.
    expect(pair(from(s, page(40, [1, 1], [NEW], { message: '901' })))?.look?.at).toBe(iso(40));
  });

  it('is not where the older is listed, may be, was named since, or is settled', () => {
    for (const p of [
      page(30, [1, 1], [NEW, OLD]),
      page(30, [1, 1], [NEW], { cut: ['la torta di @al'] }),
      page(30, [1, 1], ['un vaso']),
      page(30, [1, 1], [NEW], { sent: -1 }),
      page(30, [1, 1], [`${NEW} [M1]`]),
    ])
      expect(pair(from(raised(), p))).not.toHaveProperty('look');
    const apart = from(raised(), links(25, OLD, NEW, 'different'), page(30, [1, 1], [NEW]));
    expect(pair(apart)).not.toHaveProperty('look');
  });
});

describe('what the data says of a pair of names', () => {
  const OLD = 'la torta di @alice';
  const NEW = 'la torta di alice';
  const pair = (s: LoreState, old = OLD) => itemNamesOf(s).find((p) => p.old === old);
  const raised = (rarity = 'B1') =>
    run(names(0, `${OLD} [${rarity}]`), names(24, `${NEW} [${rarity}]`));
  /** A menu of one page seen at `h`, its own message. */
  const menu = (h: number, items: string[], m: Menu = {}) =>
    page(h, [1, 1], items, { message: `m${h}`, ...m });
  const unknownOf = (s: LoreState, side: 'old' | 'new' = 'old') => pair(s)?.menu?.[side];

  it('is renamed where the menu lists the newer alone, which nothing made, the older named before', () => {
    const s = from(raised(), menu(30, [NEW]), menu(50, [NEW]));
    expect(pair(s)).toMatchObject({
      status: 'open',
      by: null,
      menu: {
        old: { is: 'missing', at: iso(50), since: iso(30) },
        new: { is: 'listed', at: iso(50) },
      },
      says: {
        what: 'renamed',
        reasons: [
          'the menu lists the newer name alone',
          'no creation of the newer name is known, and an item renamed has none',
          'the bot last named the older on 6 Nov 2026, before the newer first appeared, on 7 Nov 2026',
        ],
      },
    });
    // It settles nothing, nor is it said once the owner has answered.
    expect(s.names.pairs[0]?.status).toBe('open');
    const same = pair(from(s, links(51, OLD, NEW)));
    expect(same).toMatchObject({ status: 'same', menu: { old: { is: 'missing' } } });
    expect(same).not.toHaveProperty('says');
    // A creation of the newer, after it was first seen: another item's.
    expect(pair(from(s, made(51, { name: NEW })))?.says).toEqual({
      what: 'two',
      reasons: ['the newer name has a creation of its own, which an item renamed has not'],
    });
    // Another answer says already what the older is.
    const other = from(s, names(52, 'la crostata [B1]'), links(53, OLD, 'la crostata'));
    expect(pair(other)?.says?.what).toBe('unknown');
    // A newer name an older item was renamed to: that item's creation is none of its own.
    const third = run(made(-9, { name: 'il dolce' }), names(-8, 'il dolce [B1]'));
    const joined = from(
      from(third, names(0, `${OLD} [B1]`), names(24, `${NEW} [B1]`), menu(30, [NEW])),
      links(31, 'il dolce', NEW)
    );
    expect(pair(joined)?.says?.what).toBe('renamed');
  });

  it('is two where the menu lists both: settled at once by a menu sent since the newer appeared', () => {
    const pages = [
      page(30, [1, 2], [OLD], { message: 'm' }),
      page(30.1, [2, 2], [NEW], { message: 'm', sent: 30 }),
    ];
    expect(pair(from(raised(), ...pages))).toMatchObject({
      status: 'different',
      by: 'evidence',
      evidence: { rule: 'after' },
      menu: { old: { is: 'listed' }, new: { is: 'listed' } },
    });
    // The newer first seen in that very menu: it proves nothing, and says so much.
    const first = from(run(names(0, `${OLD} [B1]`)), ...pages);
    expect(pair(first)).toMatchObject({
      status: 'open',
      says: { what: 'two', reasons: ['the menu lists both names'] },
    });
    // The next one settles it.
    expect(pair(from(first, menu(40, [OLD, NEW])))?.status).toBe('different');
  });

  it('is two by what the game said, once the owner asks again', () => {
    const s = from(raised(), names(25, `${OLD} [B1]`), links(26, OLD, NEW, 'open'));
    expect(pair(s)?.says).toEqual({
      what: 'two',
      reasons: ['the bot named the older after the newer had appeared, on 7 Nov 2026'],
    });
    const anew = from(raised(), made(48, { name: OLD }));
    expect(pair(anew)?.says?.reasons).toEqual([
      'a new item was made under the older name on 8 Nov 2026',
    ]);
  });

  it('is that both are gone where the menu lists neither', () => {
    const s = from(raised(), menu(30, ['un vaso']));
    expect(pair(s)?.says).toEqual({ what: 'gone', reasons: ['the menu lists neither name'] });
  });

  it('is not known where no look tells, with what would', () => {
    const tells = (rarity: string) =>
      `a complete menu that lists [${rarity}] would tell: every page of it, nothing selected`;
    expect(pair(raised())).toMatchObject({
      menu: {
        old: { is: 'unknown', at: null, why: 'uncovered' },
        new: { is: 'unknown', at: null, why: 'uncovered' },
      },
      says: { what: 'unknown', reasons: [tells('B1')] },
    });
    // The newer appeared since the look: the older alone is known to be gone.
    const since = from(
      run(names(0, `${OLD} [B1]`)),
      menu(10, ['un vaso']),
      names(24, `${NEW} [B1]`)
    );
    expect(pair(since)).toMatchObject({
      menu: { old: { is: 'missing' }, new: { is: 'unknown', why: 'named', at: iso(24) } },
      says: { what: 'unknown', reasons: [tells('B1')] },
    });
    // A look at another rarity tells nothing of it.
    expect(unknownOf(from(raised(), menu(30, ['un pesce [M2]'])))?.why).toBe('uncovered');
    const cut = from(raised(), menu(30, [NEW], { cut: ['la torta di @al'] }));
    expect(unknownOf(cut)).toEqual({ is: 'unknown', at: iso(30), why: 'cut' });
    expect(pair(cut)?.says?.reasons).toEqual([
      'a name the menu cuts short could be the older: select it there, and it is read whole',
    ]);
    // Edited since, its menu sent before the older was last named.
    expect(unknownOf(from(raised(), menu(30, [NEW], { sent: -1 })))).toMatchObject({
      why: 'named',
      at: iso(0),
    });
    const special = from(raised('X'), menu(30, [`${NEW} [X]`]));
    expect(unknownOf(special)?.why).toBe('special');
    expect(pair(special)?.says?.reasons).toEqual([
      'the menu does not list every item of [X]: it cannot tell',
    ]);
    const worn = run(
      names(0, `${OLD} [B1] [equipaggiabile 🗡]`),
      names(24, `${NEW} [B1] [equipaggiabile 🗡]`),
      menu(30, ['un vaso'])
    );
    expect(unknownOf(worn)?.why).toBe('equipment');
    expect(pair(worn)?.says?.reasons).toEqual(['the menu lists no equipment: it cannot tell']);
    const forwarded = run(
      event('forwarded', 0, { item: OLD, rarity: 'B1', at: iso(-5) }),
      names(24, `${NEW} [B1]`),
      menu(30, [NEW])
    );
    expect(unknownOf(forwarded)?.why).toBe('forwarded');
  });

  it('is not asked where other answers say it: both names one item’s, until one is undone', () => {
    const LAST = 'La torta di alice';
    const three = from(raised(), names(48, `${LAST} [B1]`));
    const open = (s: LoreState) => itemNamesOf(s, { status: 'open' }).map((p) => [p.old, p.new]);
    expect(open(three)).toEqual([
      [OLD, NEW],
      [OLD, LAST],
      [NEW, LAST],
    ]);
    const one = from(three, links(49, OLD, NEW), links(50, NEW, LAST));
    expect(open(one)).toEqual([]);
    expect(itemNamesOf(one, { status: 'same' })).toHaveLength(3);
    const settled = itemNamesOf(one).find((p) => p.old === OLD && p.new === LAST);
    expect(settled).toMatchObject({ status: 'same', by: 'owner', at: iso(50), settled: 'links' });
    expect(settled).not.toHaveProperty('says');
    // Kept as it was: derived when read.
    expect(one.names.pairs[1]).toMatchObject({ status: 'open', by: null });
    expect(open(from(one, links(51, NEW, LAST, 'open')))).toEqual([
      [OLD, LAST],
      [NEW, LAST],
    ]);
    // A look asks of none of them, nor is a name like theirs raised as news.
    const e = menu(60, [LAST]);
    expect(latestFound(from(one, e))?.pairs).toEqual([]);
  });

  it('is not asked where the owner said what became of the older, until that is undone', () => {
    const s = from(raised(), menu(30, [NEW]));
    for (const answer of ['removed', 'exists'] as const) {
      const gone = from(s, answers(31, OLD, answer, s));
      expect(itemNamesOf(gone, { status: 'open' })).toEqual([]);
      expect(pair(gone)).toMatchObject({
        status: 'different',
        by: 'owner',
        at: iso(31),
        settled: 'missing',
      });
      expect(latestFound(gone)?.pairs).toEqual([]);
      const back = from(gone, answers(32, OLD, 'open', gone));
      expect(pair(back)).toMatchObject({ status: 'open', says: { what: 'renamed' } });
    }
  });

  it('is told of a look kept without what it listed, once the log is read for it', () => {
    const menuPages = [
      page(30, [1, 2], [NEW], { message: 'm' }),
      page(30.1, [2, 2], ['un vaso'], { message: 'm', sent: 30, cut: ['una lunga sc'] }),
    ];
    const s = from(raised(), ...menuPages);
    if (s.looks === undefined) throw new Error('no look');
    expect(holdsUnreadLook(s)).toBe(false);
    const { look, listed } = s.looks.coverage['B1'] as NonNullable<
      (typeof s.looks.coverage)[string]
    >;
    const old: LoreState = { ...s, looks: { ...s.looks, coverage: { B1: { look, listed } } } };
    expect(stateSchema.safeParse(old).success).toBe(true);
    expect(holdsUnreadLook(old)).toBe(true);
    expect(unknownOf(old)?.why).toBe('uncovered');
    const read = (entries: BusEvent[]) =>
      from(old, { type: MENUS_LOG_EVENT, t: T, menus: menusInLog(old, entries) } as BusEvent);
    const log = [names(1, 'x [B1]'), ...menuPages, menu(20, ['un vaso'])];
    expect(read(log).looks).toEqual(s.looks);
    expect(pair(read(log))?.says?.what).toBe('renamed');
    // Not whole in the log: not told.
    expect(read(menuPages.slice(1)).looks).toEqual(old.looks);
  });
});

describe('the owner’s answer on an item missing', () => {
  const MENU = ['un vaso', 'un sasso'];
  const LAMP = 'una lampada';
  const open = () => run(KNOWN, page(1, [1, 1], MENU));
  const answered = (answer: MissingStatus) => {
    const s = open();
    return from(s, answers(2, LAMP, answer, s));
  };

  it('removes it: its entry says so, everything else stays', () => {
    const s = answered('removed');
    expect(missingItemsOf(s)).toMatchObject([{ item: LAMP, status: 'removed', at: iso(2) }]);
    expect(catalogueNow(s)[LAMP]).toEqual({ ...s.catalogue[LAMP], removed: iso(2) });
    expect(catalogueNow(s)['un vaso']).not.toHaveProperty('removed');
    expect(s.players).toEqual(open().players);
    // Later looks that miss it ask nothing.
    const again = from(s, page(5, [1, 1], MENU, { message: '901' }));
    expect(missingItemsOf(again)).toMatchObject([
      { status: 'removed', at: iso(2), first: { at: iso(1) }, last: { at: iso(5) } },
    ]);
    // The owner undoes it.
    const back = from(s, answers(3, LAMP, 'open', s));
    expect(catalogueNow(back)).toBe(back.catalogue);
    expect(missing(back, 'open')).toEqual([LAMP]);
  });

  it('that it exists hides it until a look begun since misses it again', () => {
    const s = answered('exists');
    expect(missing(s)).toEqual([]);
    expect(missing(s, 'exists')).toEqual([LAMP]);
    const late = page(5, [1, 1], MENU, { message: '901', sent: 1.5 });
    expect(missing(from(s, late))).toEqual([]);
    const again = from(s, page(5, [1, 1], MENU, { message: '901' }));
    expect(missingItemsOf(again)).toMatchObject([
      { status: 'open', raised: iso(5), first: { at: iso(1) }, last: { at: iso(5) } },
    ]);
  });

  it('is undone by the bot’s own word on it since, and by nothing less', () => {
    const s = answered('removed');
    const found = (e: BusEvent, was = s) =>
      told(was, e).filter((a) => a.type === 'missingItemFound');
    for (const e of [
      names(3, `${LAMP} [B1]`),
      page(3, [1, 4], [LAMP], { message: '901' }),
      event('flowRefused', 3, { reason: 'several', items: [{ item: LAMP, rarity: 'B1' }] }),
    ]) {
      expect(missing(from(s, e))).toEqual([]);
      expect(catalogueNow(from(s, e))[LAMP]).not.toHaveProperty('removed');
      expect(found(e)).toMatchObject([
        { payload: { item: LAMP, status: 'removed', found: 'named' } },
      ]);
    }
    const old = { ...names(3, `${LAMP} [B1]`), edited: true };
    for (const e of [
      // An edit of a message sent before the answer, or that does not say when.
      { ...old, sent: T + 1.5 * HOUR } as unknown as BusEvent,
      old as unknown as BusEvent,
      event('used', 3, {
        player: 'bob',
        owner: false,
        item: 'x',
        found: [{ item: LAMP, rarity: 'B1', tags: [], qty: 1, level: null }],
      }),
      event('forwarded', 3, { item: LAMP, rarity: 'B1', at: iso(-3) }),
      made(3, { kind: 'utility', name: LAMP }),
      event('profile', 3, { player: 'bob', owner: false, equipment: { weapon: { item: LAMP } } }),
    ]) {
      expect(missing(from(s, e))).toEqual([LAMP]);
      expect(found(e)).toEqual([]);
    }
    // Open still, one sent since the look finds it.
    expect(missing(from(open(), { ...old, sent: T + 1.5 * HOUR } as unknown as BusEvent))).toEqual(
      []
    );
  });

  it('is undone by a new item of its name, which is another', () => {
    const s = answered('removed');
    for (const e of [
      made(3, { name: LAMP }),
      made(3, {
        kind: 'recipe',
        name: 'La luce',
        gained: { item: LAMP, rarity: 'L1', tags: [], qty: 1, level: null },
      }),
      event('forwarded', 3, { item: LAMP, rarity: 'B1', at: iso(2.5) }),
      names(3, `${LAMP} [M1]`),
    ]) {
      expect(told(s, e)).toContainEqual({
        type: 'missingItemFound',
        payload: expect.objectContaining({ item: LAMP, found: 'taken' }) as object,
      });
      const anew = from(s, e);
      expect(catalogueNow(anew)[LAMP]).not.toHaveProperty('removed');
      // The new one, missed by a look since, is a question of its own.
      if (e.type === 'loregame.generated' && e['kind'] === 'item')
        expect(missingItemsOf(from(anew, page(9, [1, 1], MENU, { message: '9' })))).toMatchObject([
          { status: 'open', first: { at: iso(9) } },
        ]);
    }
  });

  it('is missing no more where a later look lists a label that may be its own', () => {
    const e = page(5, [1, 1], MENU, { message: '901', cut: ['una lampa'] });
    expect(missing(from(open(), e))).toEqual([]);
    expect(told(open(), e)).toMatchObject([
      { type: 'missingItemFound', payload: { found: 'label' } },
    ]);
    // The owner's answer stands: the bot did not name it.
    expect(missing(from(answered('removed'), e))).toEqual([LAMP]);
  });

  it('is refused, with why', () => {
    const s = from(open(), names(3, 'un lume [B1]'));
    const why = (item: string, of = s) => missingRefused(of, { item, answer: 'removed' });
    expect(why(LAMP)).toBeUndefined();
    expect(why('un orso')).toContain('no catalogued item');
    expect(why('un vaso')).toContain('no complete look');
    expect(why(LAMP, from(s, links(4, LAMP, 'un lume')))).toContain('“un lume” now');
  });

  it('may be of several at once: one event, told as one', () => {
    const s = run(KNOWN, page(1, [1, 1], ['un vaso']));
    const asked = [
      { item: LAMP, answer: 'exists' as const },
      { item: 'un sasso', answer: 'removed' as const },
      { item: 'un vaso', answer: 'removed' as const },
      { item: LAMP, answer: 'removed' as const },
    ];
    const { facts, same, refused } = missingAnswersOf(s, asked);
    // Of an item answered twice, the last.
    expect(facts.map((f) => [f.item, f.answer])).toEqual([
      [LAMP, 'removed'],
      ['un sasso', 'removed'],
    ]);
    expect(same).toEqual([]);
    expect(refused).toMatchObject([{ item: 'un vaso' }]);
    const e = event('missing', 2, { answers: facts });
    expect(told(s, e)).toMatchObject([
      {
        type: 'missingItemsAnswered',
        payload: {
          items: [
            { item: 'un sasso', status: 'removed', before: 'open' },
            { item: LAMP, status: 'removed', before: 'open' },
          ],
        },
      },
    ]);
    const gone = from(s, e);
    expect(missing(gone, 'removed')).toEqual(['un sasso', LAMP]);
    expect(missingAnswersOf(gone, asked.slice(3))).toEqual({
      facts: [],
      same: [LAMP],
      refused: [],
    });
  });

  it('is kept by a rebuild that finds no look', () => {
    const s = open();
    const fact = answers(2, LAMP, 'removed', s);
    const rebuilt = run(KNOWN, fact);
    expect(catalogueNow(rebuilt)[LAMP]?.removed).toBe(iso(2));
    expect(run(KNOWN, event('missing', 2, { item: LAMP })).looks).toBeUndefined();
  });
});

describe('what a missing item may be called now', () => {
  it('is an item of its rarity first seen since it was last named, the most alike first', () => {
    const s = run(
      KNOWN,
      names(1, 'una candela [B1]'),
      names(2, 'una lampada [B1]'),
      names(3, 'un orso [B1]', 'una lampadina [M1]', 'una lancia [B1] [equipaggiabile 🗡]'),
      made(4, { name: 'una lampara' }),
      names(5, 'una lampadina blu [B1]'),
      page(
        6,
        [1, 1],
        ['un vaso', 'un sasso', 'una candela', 'un orso', 'una lampara', 'una lampadina blu']
      )
    );
    expect(missingItemsOf(s)).toMatchObject([
      {
        item: 'una lampada',
        candidates: [
          { item: 'una lampara', made: true },
          { item: 'una lampadina blu', made: false, first: iso(5) },
          { item: 'un orso', made: false },
        ],
      },
    ]);
  });

  it('is measured by the characters two names share', () => {
    expect(likeness('Un vaso', 'un vaso')).toBe(1);
    expect(likeness('un vaso', 'xyz')).toBe(0);
    expect(likeness('aaa', 'aa')).toBe(0.67);
    expect(likeness('a', 'a')).toBe(1);
    expect(likeness('', '')).toBe(0);
  });

  it('is refused for one whose name a new item took, never asked about before', () => {
    const s = run(
      names(0, 'un vaso [B1]'),
      names(5, 'una giara [B1]'),
      made(6, { name: 'un vaso' })
    );
    expect(namesRefused(s, { old: 'un vaso', new: 'una giara', answer: 'same' })).toContain(
      'new item'
    );
    expect(
      namesRefused(s, { old: 'un vaso', new: 'una giara', answer: 'different' })
    ).toBeUndefined();
  });
});

describe('what is told of a complete look', () => {
  const OLD = 'la torta di @alice';
  const NEW = 'la torta di alice';
  const before = () => run(KNOWN, names(0, `${OLD} [B1]`), names(3, `${NEW} [B1]`));
  const look = (h: number, o: Menu = {}) =>
    page(h, [1, 1], ['un vaso', 'un sasso', NEW], {
      message: `m${h}`,
      cut: ['una lunga sc'],
      ...o,
    });

  it('is announced once: what it found new', () => {
    const s = before();
    expect(told(s, look(5))).toMatchObject([
      {
        type: 'menuLookFound',
        payload: {
          look: { at: iso(5) },
          items: [{ item: 'una lampada' }, { item: OLD }],
          unknown: [{ label: 'una lunga sc' }],
          pairs: [{ old: OLD, new: NEW }],
        },
      },
    ]);
    const seen = from(s, look(5));
    expect(told(seen, look(6))).toEqual([]);
    // Every finding of the latest is there still for the notice, which knows what was told.
    expect(latestFound(from(seen, look(6)))?.items).toHaveLength(2);
    expect(latestFound(s)).toBeNull();
    const answer = answers(6, 'una lampada', 'exists', seen);
    expect(told(seen, answer)).toMatchObject([
      { type: 'missingItemAnswered', payload: { status: 'exists', before: 'open' } },
    ]);
    expect(told(from(seen, answer), look(7))).toMatchObject([
      { payload: { items: [{ item: 'una lampada' }], unknown: [], pairs: [] } },
    ]);
  });

  it('is one notice: an item of a pair told once, what is new alone', () => {
    const found = latestFound(from(before(), look(5)));
    if (found === null) throw new Error('no look');
    expect(lookText(found).split('\n')).toEqual([
      `The ingredient menu was seen whole (${iso(5)}).`,
      'Not in it, 1 (B1: 1): “una lampada”.',
      expect.stringContaining('answerMissingItem') as string,
      `Names that look alike, only the newer in it, 1 (B1: 1): “${OLD}” and “${NEW}”.`,
      expect.stringContaining('answerItemNames') as string,
      'Names cut short that no known item explains, 1 (rarity not told: 1): “una lunga sc…”.',
      expect.stringContaining('Select each') as string,
    ]);
    const [item] = found.items;
    const [pair] = found.pairs;
    if (item === undefined || pair === undefined) throw new Error('not found');
    const of = (n: number) => Array.from({ length: n }, (_, i) => i);
    const rarities = ['B10', 'B2', 'B2'];
    const rarity = (i: number): string => rarities[i % 3] as string;
    const long = 'x'.repeat(200);
    const many = lookText({
      look: { ...found.look, rarity: 'B2' },
      items: of(70).map((i) => ({ ...item, item: `la cosa ${i}`, rarity: rarity(i) })),
      unknown: of(70).map((i) => ({ label: `un tale ${i}`, rarity: rarity(i), look: found.look })),
      pairs: of(70).map((i) => ({ ...pair, old: `${long}${i}`, new: long, rarity: rarity(i) })),
    });
    expect(many).toContain('whole for [B2]');
    expect(many).toContain(
      'Not in it, 70 (B2: 46, B10: 24): “la cosa 0”, “la cosa 1”, “la cosa 2”, “la cosa 3”, “la cosa 4”, and 65 more.'
    );
    expect(many).toContain('“un tale 4…”, and 65 more.');
    expect(many.split('\n')).toHaveLength(7);
    expect(many.length).toBeLessThan(1500);
  });
});
