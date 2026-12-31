import { type BusEvent } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import { announce, reduce as reduceOne } from '#test/refs.ts';
import {
  currentItemName,
  initialItemNames,
  type ItemLink,
  itemLinksOf,
  type ItemPair,
  looseName,
  type NameAnswer,
  raisedText,
} from './item-names.ts';
import { linked } from './linked.ts';
import {
  creationOf,
  creationsOf,
  discoveryOf,
  forwardedTells,
  held,
  holdersOf,
  holdsUnraised,
  initialState,
  inventoryOfPlayer,
  itemNamesOf,
  itemPicturesView,
  type LoreState,
  NAMES_LOG_EVENT,
  namesInLog,
  namesOf,
  namesRefused,
  playerOf,
  recipeMadeOf,
  recipesOf,
  shopOf,
  stateSchema,
  statOf,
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
const iso = (h: number): string => new Date(T + h * HOUR).toISOString();
const OLD = 'la torta di @alice';
const NEW = 'la torta di alice';

const GROUP = '-1001';
let ids = 0;
const event = (type: string, h: number, fields: Record<string, unknown>): BusEvent =>
  ({ type: `loregame.${type}`, t: T + h * HOUR, chat: GROUP, ...fields }) as unknown as BusEvent;
const thing = (item: string, rarity = 'B1', tags: string[] = []) => ({
  item,
  rarity,
  tags,
  level: null,
});
/** A player's drop, `h` hours in. */
const drop = (h: number, player: string, item: string, o: { rarity?: string; qty?: number } = {}) =>
  event('playerTurn', h, {
    player,
    owner: player === 'alice',
    command: '/lore',
    outcome: {
      kind: 'gain',
      bot: 'LoreGameBot',
      item,
      rarity: o.rarity ?? 'B1',
      qty: o.qty ?? 1,
      tags: [],
      place: { name: 'Il Bosco Inventato', code: 'B1' },
    },
    message: `${(ids += 1)}`,
    answer: `${(ids += 1)}`,
  });
/** An inventory listing: a part of it (with a filter), or whole. */
const lists = (
  h: number,
  player: string,
  items: Record<string, number>,
  o: { whole?: boolean; edited?: true; sent?: number; rarity?: string } = {}
) =>
  event('inventory', h, {
    player,
    owner: player === 'alice',
    filter: o.whole === true ? null : 'torta',
    items: Object.entries(items).map(([item, qty]) => ({ ...thing(item, o.rarity), qty })),
    cut: false,
    page: o.whole === true ? { first: true, last: true } : null,
    message: `${(ids += 1)}`,
    ...(o.edited === undefined ? {} : { edited: true }),
    ...(o.sent === undefined ? {} : { sent: T + o.sent * HOUR }),
  });
const generated = (h: number, fields: Record<string, unknown>) =>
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
const forwarded = (h: number, item: string, at: number, rarity = 'B1') =>
  event('forwarded', h, { item, rarity, at: iso(at) });
const answers = (h: number, answer: NameAnswer, old = OLD, name = NEW) =>
  event('names', h, { old, new: name, answer });

const run = (...events: BusEvent[]): LoreState => events.reduce(reduce, initialState());
const from = (s: LoreState, ...events: BusEvent[]): LoreState => events.reduce(reduce, s);
const pair = (s: LoreState, old = OLD, name = NEW): ItemPair => {
  const p = s.names.pairs.find((x) => x.old === old && x.new === name);
  if (p === undefined) throw new Error('no such pair');
  return p;
};
/** The old name dropped, then the new: renamed, as far as anyone can tell. */
const renamed = () => run(drop(0, 'bob', OLD), drop(24, 'carol', NEW));
const told = (before: LoreState, e: BusEvent) => announce(before, reduce(before, e), e);
const types = (before: LoreState, e: BusEvent) => told(before, e).map((a) => a.type);

describe('two item names that look alike', () => {
  it('are compared loosely, for the question alone', () => {
    expect(looseName('  La  Torta di\n@Alice ')).toBe('latortadialice');
    // An @ before no word stays; so does anything else.
    expect(looseName('un caffè @ casa!')).toBe('uncaffè@casa!');
    expect(looseName('un caffe\u0300')).toBe('uncaffè');
  });

  it.each([
    ['an @', 'la torta di @alice', 'la torta di alice'],
    ['a capital', 'la torta di alice', 'La torta di alice'],
    ['the spacing', 'la torta  di alice', 'la torta di alice'],
    ['a line break made a space', 'una torta\ndi mele', 'una torta di mele'],
    ['a line break removed', '🍎🍐\n🍋🍇', '🍎🍐🍋🍇'],
    ['a space removed', 'una torta di mele', 'una tortadi mele'],
  ])('differing by %s alone, are asked about, and stay two items', (_, a, b) => {
    const s = run(drop(0, 'bob', a), drop(24, 'carol', b));
    expect(s.names.pairs).toEqual([
      {
        old: a,
        new: b,
        rarity: 'B1',
        since: { old: iso(0), new: iso(24) },
        raised: iso(24),
        status: 'open',
        by: null,
        at: iso(24),
        evidence: null,
        recreated: null,
        joined: null,
      },
    ]);
    expect(stateSchema.safeParse(s).success).toBe(true);
    // Asked about, never linked: the state is read as it is kept.
    expect(linked(s)).toBe(s);
    expect(Object.keys(s.catalogue)).toEqual([a, b]);
    expect(discoveryOf(s, { kind: 'item', name: a })?.by).toEqual({ username: 'bob' });
    expect(discoveryOf(s, { kind: 'item', name: b })?.by).toEqual({ username: 'carol' });
  });

  it('are not asked about when they differ otherwise, or by their rarity, or one is not known', () => {
    const other = run(drop(0, 'bob', OLD), drop(1, 'bob', 'la torta di alicia'));
    const rarity = run(drop(0, 'bob', OLD), drop(1, 'bob', NEW, { rarity: 'M1' }));
    const unknown = run(drop(0, 'bob', OLD), drop(1, 'bob', NEW, { rarity: '' }));
    for (const s of [other, rarity, unknown]) expect(s.names.pairs).toEqual([]);
    // Its rarity told: asked then, once.
    const later = from(unknown, drop(2, 'bob', NEW), drop(3, 'bob', NEW));
    expect(later.names.pairs).toMatchObject([
      { old: OLD, new: NEW, since: { new: iso(1) }, raised: iso(2), status: 'open' },
    ]);
  });

  it('are none of nothing but white space, nor told alike again once the owner said they are two', () => {
    expect(run(drop(0, 'bob', ' '), drop(1, 'bob', '\n')).names.pairs).toEqual([]);
    const [a, b] = ['una torta\ndi mele', 'una tortadi mele'];
    expect(run(drop(0, 'bob', a), drop(1, 'bob', b, { rarity: 'M1' })).names.pairs).toEqual([]);
    const s = run(drop(0, 'bob', a), drop(24, 'bob', b), answers(25, 'different', a, b));
    const later = from(s, drop(26, 'carol', b), event('namesSeen', 27, { last: {}, pairs: [] }));
    expect(later.names).toEqual(s.names);
    expect(Object.keys(linked(later).catalogue)).toEqual([a, b]);
  });

  it('have as the older the one first seen, or made, earlier', () => {
    // The new name dropped; the old name's creation, forwarded later, is from before.
    const s = run(drop(24, 'carol', NEW), forwarded(30, OLD, 0));
    expect(pair(s)).toMatchObject({ since: { old: iso(0), new: iso(24) }, status: 'open' });
    // First seen in one message: the one named first; and that one message tells them apart.
    const together = run(lists(0, 'bob', { [NEW]: 1, [OLD]: 1 }));
    expect(pair(together, NEW, OLD)).toMatchObject({ status: 'different' });
  });

  it('are each asked about with every other that looks like it', () => {
    const third = 'La torta di alice';
    const s = from(renamed(), drop(48, 'dave', third));
    expect(s.names.pairs.map((p) => [p.old, p.new])).toEqual([
      [OLD, NEW],
      [OLD, third],
      [NEW, third],
    ]);
  });
});

describe('what tells two names apart', () => {
  const by = (rule: string) => ({ status: 'different', by: 'evidence', evidence: { rule } });

  it('is a creation of the newer’s own: made, assembled, forwarded, or a recipe’s product', () => {
    const first = drop(0, 'bob', OLD);
    const item = run(first, generated(24, { name: NEW, answer: '77' }));
    expect(pair(item)).toMatchObject({
      ...by('created'),
      at: iso(24),
      evidence: { event: null, chat: GROUP, message: '77', at: iso(24) },
    });
    const made = thing(NEW);
    const equipment = generated(24, { kind: 'equipment', name: NEW, gained: made });
    expect(pair(run(first, equipment))).toMatchObject(by('created'));
    expect(pair(run(first, forwarded(48, NEW, 24)))).toMatchObject(by('created'));
    // A recipe's product is an item of a name of its own: known once a craft shows it.
    const recipe = generated(20, { kind: 'recipe', name: 'La torta', gained: made, used: [] });
    const secret = run(first, recipe);
    expect(secret.names.pairs).toEqual([]);
    expect(pair(from(secret, drop(24, 'bob', NEW)))).toMatchObject(by('created'));
    // Its creation told only after both were seen.
    expect(pair(from(renamed(), forwarded(50, NEW, 20)))).toMatchObject({
      ...by('created'),
      evidence: { at: iso(20), chat: null },
    });
  });

  it('is no copy of it, no item made usable, and no creation an amendment tells', () => {
    const first = drop(0, 'bob', OLD);
    const copy = generated(24, { kind: 'blueprint', name: NEW, gained: thing(NEW) });
    expect(pair(run(first, copy)).status).toBe('open');
    const usable = generated(30, { kind: 'utility', name: NEW });
    const amend = event('amendCreation', 31, {
      kind: 'item',
      name: NEW,
      player: 'bob',
      reason: 'theirs',
      made: iso(1),
    });
    expect(pair(from(renamed(), usable, amend))).toMatchObject({ status: 'open', evidence: null });
  });

  it('is no creation of the newer made after it was first seen', () => {
    // The game refuses a name taken: the item first seen under it had lost it by then.
    expect(pair(from(renamed(), generated(48, { name: NEW })))).toMatchObject({
      status: 'open',
      evidence: null,
    });
  });

  it('is one message naming both', () => {
    const s = from(renamed(), lists(30, 'dave', { [OLD]: 1, [NEW]: 2 }));
    expect(pair(s)).toMatchObject({
      ...by('together'),
      evidence: { event: 'loregame.inventory', chat: GROUP, at: iso(30) },
    });
  });

  it.each<[string, (h: number) => BusEvent]>([
    ['a drop', (h) => drop(h, 'bob', OLD)],
    ['an inventory', (h) => lists(h, 'bob', { [OLD]: 1 })],
    [
      'the shop',
      (h) =>
        event('shop', h, {
          player: 'bob',
          owner: false,
          sagra: null,
          items: [{ ...thing(OLD), price: 5, bought: false }],
          message: '5',
        }),
    ],
    [
      'a recipe’s list',
      (h) =>
        event('recipe', h, {
          player: 'bob',
          owner: false,
          name: 'La cena',
          lacking: [{ ...thing(OLD), qty: 1 }],
          held: [],
          message: '5',
        }),
    ],
    [
      'the ingredient picker, its rarity not told',
      (h) =>
        event('ingredients', h, { items: [{ item: OLD, rarity: '', tags: null }], message: '5' }),
    ],
    [
      'a gift',
      (h) =>
        event('gift', h, {
          player: 'bob',
          owner: false,
          kind: 'item',
          to: 'carol',
          toOwner: false,
          item: OLD,
          qty: 1,
          rarity: 'B1',
          tags: [],
          answer: '5',
        }),
    ],
    [
      'a name typed that several items match',
      (h) =>
        event('flowRefused', h, {
          player: 'bob',
          owner: false,
          flow: 'utility',
          reason: 'several',
          command: false,
          cost: null,
          items: [{ item: OLD, rarity: 'B1' }],
          message: '5',
        }),
    ],
  ])('is the older named by the bot after the newer was first seen: %s', (_, says) => {
    expect(pair(from(renamed(), says(30)))).toMatchObject({
      ...by('after'),
      at: iso(30),
      evidence: { chat: GROUP, at: iso(30), message: expect.any(String) },
    });
  });

  it('is nothing the bot said before, of another rarity, or that a player or a creation tells', () => {
    const s = renamed();
    const says = [
      drop(12, 'bob', OLD),
      drop(30, 'bob', OLD, { rarity: 'M1' }),
      event('usePicture', 30, {
        player: 'bob',
        owner: false,
        typed: OLD,
        command: '1',
        answer: '2',
        media: 'photo',
      }),
      event('used', 30, {
        player: 'bob',
        owner: false,
        item: 'uno scatolone',
        found: [thing(OLD)],
      }),
      generated(30, { kind: 'blueprint', name: OLD, gained: thing(OLD) }),
      event('flowRefused', 30, {
        player: 'bob',
        owner: false,
        flow: 'item',
        reason: 'exists',
        command: false,
        cost: null,
      }),
    ];
    for (const e of says)
      expect(pair(from(s, e))).toMatchObject({ status: 'open', evidence: null });
  });

  it('is no edit of a message sent before the newer was first seen, nor one whose time is not told', () => {
    const s = renamed();
    const page = (o: object) => lists(30, 'bob', { [OLD]: 1 }, { edited: true, ...o });
    expect(pair(from(s, page({ sent: 12 }))).evidence).toBeNull();
    expect(pair(from(s, page({}))).evidence).toBeNull();
    // Both on one page of it: it may repeat what it said then.
    const both = lists(30, 'bob', { [OLD]: 1, [NEW]: 1 }, { edited: true, sent: 12 });
    expect(pair(from(s, both)).evidence).toBeNull();
    expect(pair(from(s, page({ sent: 25 })))).toMatchObject({
      ...by('after'),
      at: iso(30),
      evidence: { at: iso(25) },
    });
    // A purchase is told by an edit alone.
    const buys = (sent: object) =>
      event('purchase', 30, {
        player: 'bob',
        owner: false,
        ...thing(OLD),
        price: 5,
        qty: 1,
        message: '5',
        ...sent,
      });
    expect(pair(from(s, buys({}))).evidence).toBeNull();
    expect(pair(from(s, buys({ sent: T + 26 * HOUR }))).evidence).toMatchObject({ at: iso(26) });
  });

  it('is nothing of the older once it was made anew: they are asked about still', () => {
    const made = generated(30, { name: OLD, answer: '90' });
    const s = from(renamed(), made, drop(31, 'bob', OLD), lists(32, 'bob', { [OLD]: 1, [NEW]: 1 }));
    expect(pair(s)).toMatchObject({
      status: 'open',
      evidence: null,
      recreated: { at: iso(30), chat: GROUP, message: '90' },
    });
    // Its creation told later: what was taken as evidence since is none, and they are asked again.
    const before = from(renamed(), drop(31, 'bob', OLD));
    expect(pair(before).status).toBe('different');
    const after = from(before, forwarded(40, OLD, 30));
    expect(pair(after)).toMatchObject({ status: 'open', by: null, evidence: null, at: iso(40) });
    expect(types(before, forwarded(40, OLD, 30))).toEqual(['itemNamesRaised']);
    // What the bot said before it was made anew still tells them apart.
    const sooner = from(renamed(), drop(26, 'bob', OLD), forwarded(40, OLD, 30));
    expect(pair(sooner)).toMatchObject({ ...by('after'), recreated: { at: iso(30) } });
    // The owner's own answer stands.
    const theirs = from(renamed(), answers(25, 'different'), drop(31, 'bob', OLD));
    expect(pair(theirs).evidence).not.toBeNull();
    expect(pair(from(theirs, forwarded(40, OLD, 30)))).toMatchObject({
      status: 'different',
      by: 'owner',
      evidence: null,
    });
  });

  it('never undoes the owner’s answer: kept on the pair for them to see', () => {
    const s = from(renamed(), answers(25, 'same'), drop(30, 'bob', OLD));
    expect(pair(s)).toMatchObject({ status: 'same', by: 'owner', evidence: { rule: 'after' } });
    // Reopened, the same words settle nothing; new ones do not either, the evidence being known.
    const open = from(s, answers(31, 'open'));
    expect(pair(open)).toMatchObject({ status: 'open', by: 'owner', evidence: { at: iso(30) } });
  });
});

describe('the owner’s answer', () => {
  it('makes two names one item, read under the newer, and nothing kept changes', () => {
    const before = from(renamed(), generated(-5, { name: OLD, player: 'dave', answer: '3' }));
    const s = from(before, answers(25, 'same'));
    expect(pair(s)).toMatchObject({ status: 'same', by: 'owner', at: iso(25) });
    expect(s).toEqual({ ...before, names: s.names });
    const view = linked(s);
    expect(linked(s)).toBe(view);
    expect(linked(view)).toBe(view);
    expect(stateSchema.safeParse(view).success).toBe(true);
    expect(view.catalogue).toEqual({
      [NEW]: { rarity: 'B1', tags: [], first: iso(0), via: 'drop', seen: iso(0) },
    });
    // Its discovery is the first owner's, its creation the original's.
    expect(Object.keys(view.discoveries.items)).toEqual([NEW]);
    expect(discoveryOf(view, { kind: 'item', name: NEW })).toMatchObject({
      by: { username: 'bob' },
      at: iso(0),
      group: { by: { username: 'bob' } },
    });
    for (const name of [OLD, NEW])
      expect(creationOf(view, { kind: 'item', name })).toMatchObject({
        name: NEW,
        named: OLD,
        author: { player: { username: 'dave' } },
      });
    expect(holdersOf(view, NEW).map((h) => h.player)).toEqual([
      { username: 'bob' },
      { username: 'carol' },
    ]);
    // Undone, each has exactly what it had: the same answers as before.
    for (const undone of ['open', 'different'] as const) {
      const again = from(s, answers(26, undone));
      expect(linked(again)).toBe(again);
      expect({ ...again, names: before.names }).toEqual(before);
    }
  });

  it('is any, any time, over the game’s words too, and the same twice is one', () => {
    const settled = from(renamed(), drop(30, 'bob', OLD));
    expect(pair(settled).status).toBe('different');
    const same = from(settled, answers(31, 'same'));
    expect(pair(same)).toMatchObject({ status: 'same', by: 'owner' });
    expect(reduce(same, answers(32, 'same'))).toBe(same);
    expect(pair(from(same, answers(33, 'different')))).toMatchObject({ by: 'owner', at: iso(33) });
    // One the game settled, confirmed by the owner, is theirs.
    expect(pair(from(settled, answers(31, 'different'))).by).toBe('owner');
    // Not an answer: nothing.
    expect(reduce(same, event('names', 34, { old: OLD, new: NEW, answer: 'boh' }))).toBe(same);
  });

  it('chains: an item renamed twice', () => {
    const third = 'La torta di alice';
    const s = from(
      renamed(),
      drop(48, 'dave', third),
      answers(50, 'same'),
      answers(51, 'same', NEW, third)
    );
    expect(Object.keys(linked(s).catalogue)).toEqual([third]);
    expect(linked(s).catalogue[third]).toMatchObject({ first: iso(0) });
    expect(held(linked(s))).toEqual({});
    expect(holdersOf(linked(s), third)).toHaveLength(3);
    const links = itemLinksOf(s.names);
    expect([OLD, NEW, third, 'altro'].map((n) => currentItemName(links, n))).toEqual([
      third,
      third,
      third,
      'altro',
    ]);
    // The first link undone leaves the second.
    expect(Object.keys(linked(from(s, answers(52, 'different'))).catalogue)).toEqual([OLD, third]);
  });

  it('is refused where others say otherwise, with why', () => {
    const third = 'La torta di alice';
    const s = from(renamed(), drop(48, 'dave', third), drop(49, 'dave', 'una pigna'));
    const why = (state: LoreState, old: string, name: string, answer: NameAnswer) =>
      namesRefused(state, { old, new: name, answer });
    expect(why(s, OLD, NEW, 'same')).toBeUndefined();
    expect(why(s, OLD, OLD, 'same')).toBe('one name, not two');
    expect(why(s, OLD, 'un orso', 'same')).toBe('“un orso” is no catalogued item’s name');
    expect(why(s, NEW, OLD, 'same')).toContain('is the older name');
    // A pair no one asked about may be answered too, the older first.
    expect(why(s, OLD, 'una pigna', 'different')).toBeUndefined();
    expect(why(s, 'una pigna', OLD, 'different')).toContain('is the older name');
    const one = from(s, answers(50, 'same'));
    expect(why(one, OLD, third, 'same')).toBe(`“${OLD}” is “${NEW}” already`);
    // Told different, the two are never joined through a third.
    const apart = from(one, answers(51, 'different', OLD, third));
    expect(why(apart, NEW, third, 'same')).toContain('are different items');
    // Joined through a third, the two are not different until that is undone.
    const both = from(s, answers(50, 'same', OLD, third), answers(51, 'same', NEW, third));
    expect(why(both, OLD, NEW, 'different')).toContain('by other answers');
    expect(why(both, OLD, NEW, 'open')).toBeUndefined();
    // The log's own are held to the same: refused, nothing changes.
    expect(reduce(apart, answers(52, 'same', NEW, third)).names).toBe(apart.names);
    // Nor does a chain lead back, whatever the log holds.
    expect(reduce(one, answers(52, 'same', NEW, OLD)).names.pairs).toHaveLength(3);
    const chain = from(one, answers(52, 'same', NEW, third));
    expect(why(chain, third, OLD, 'same')).toBe(`“${OLD}” is “${third}” already, by other answers`);
    expect(reduce(chain, answers(53, 'same', third, OLD)).names).toBe(chain.names);
  });

  it('is kept by a rebuild, whose log may tell the two another way round, or not at all', () => {
    // An export's earlier sighting makes the other the older: the owner's word stands.
    const s = run(drop(0, 'dave', NEW), drop(1, 'bob', OLD), answers(25, 'same'));
    expect(s.names.pairs).toMatchObject([{ old: OLD, new: NEW, status: 'same', by: 'owner' }]);
    expect(Object.keys(linked(s).catalogue)).toEqual([NEW]);
    const unknown = run(answers(25, 'same'), drop(26, 'bob', NEW));
    expect(unknown.names.pairs).toMatchObject([
      { status: 'same', since: { old: iso(25), new: iso(25) } },
    ]);
  });
});

describe('what a linked item’s names hold together', () => {
  const joined = (...events: BusEvent[]) => {
    const s = from(run(...events), answers(100, 'same'));
    return linked(s);
  };
  const bobs = (s: LoreState) => inventoryOfPlayer(s, 'bob')?.items[NEW];

  it('adds up what is gained', () => {
    const s = joined(drop(0, 'bob', OLD, { qty: 2 }), drop(24, 'bob', NEW));
    expect(bobs(s)).toMatchObject({ qty: 3, exact: false, date: iso(24) });
    expect(inventoryOfPlayer(s, 'bob')?.held).toBe(1);
  });

  it('counts once what the bot says is held under the new name', () => {
    const start = [lists(0, 'bob', { [OLD]: 2 }, { whole: true })];
    // A part of a listing: three in all, then one more.
    const part = joined(...start, lists(24, 'bob', { [NEW]: 3 }), drop(25, 'bob', NEW));
    expect(bobs(part)).toMatchObject({ qty: 4, exact: true });
    // A whole listing replaces everything.
    const whole = joined(...start, lists(24, 'bob', { [NEW]: 3 }, { whole: true }));
    expect(bobs(whole)).toMatchObject({ qty: 3, exact: true });
    // And after the old name's own: what is gained adds to it.
    const after = joined(...start, drop(24, 'bob', NEW));
    expect(bobs(after)).toMatchObject({ qty: 3, exact: true });
    // A recipe that lacks it: none.
    const lacks = joined(
      ...start,
      drop(20, 'dave', NEW),
      event('recipe', 24, {
        player: 'bob',
        owner: false,
        name: 'La cena',
        lacking: [{ ...thing(NEW), qty: 1 }],
        held: [],
      })
    );
    expect(bobs(lacks)).toMatchObject({ qty: 0, exact: true });
    expect(holdersOf(lacks, NEW).map((h) => h.player)).toEqual([{ username: 'dave' }]);
  });

  it('takes what is lost under the new name from what the old one had', () => {
    const start = [lists(0, 'bob', { [OLD]: 3 }, { whole: true })];
    const gives = event('gift', 24, {
      player: 'bob',
      owner: false,
      kind: 'item',
      to: 'carol',
      toOwner: false,
      ...thing(NEW),
      qty: 1,
      answer: '5',
    });
    const enters = event('travel', 25, {
      player: 'bob',
      owner: false,
      kind: 'arrived',
      place: { name: 'Il Colle', code: 'B2' },
      consumed: [thing(NEW)],
      answer: '6',
    });
    const s = joined(...start, gives, enters);
    expect(bobs(s)).toMatchObject({ qty: 1, exact: true });
    expect(inventoryOfPlayer(s, 'carol')?.items[NEW]).toMatchObject({ qty: 1 });
    // What is gained after is not taken for what was owed before.
    expect(bobs(joined(...start, gives, enters, drop(26, 'bob', NEW)))).toMatchObject({ qty: 2 });
    // More lost than either had: none, not exactly.
    const more = joined(drop(0, 'bob', OLD), gives, enters, drop(26, 'bob', NEW));
    expect(bobs(more)).toMatchObject({ qty: 1, exact: false });
    // What is kept aside for it is no answer of an inventory's.
    const open = run(...start, gives);
    expect(playerOf(open, 'bob')?.inventory.aside).toEqual({ [NEW]: { told: null, owed: 1 } });
    expect(inventoryOfPlayer(open, 'bob')).not.toHaveProperty('aside');
    // A whole listing, naming everything, clears it.
    const clear = from(open, lists(30, 'bob', { [NEW]: 2 }, { whole: true }));
    expect(playerOf(clear, 'bob')?.inventory).not.toHaveProperty('aside');
  });

  it('keeps apart, unlinked, what each had: the same as if never asked', () => {
    const events = [
      lists(0, 'bob', { [OLD]: 3 }, { whole: true }),
      lists(24, 'bob', { [NEW]: 1 }),
      drop(25, 'bob', NEW),
    ];
    const s = from(run(...events), answers(100, 'same'), answers(101, 'different'));
    expect(inventoryOfPlayer(linked(s), 'bob')?.items).toMatchObject({
      [OLD]: { qty: 3, exact: true },
      [NEW]: { qty: 2, exact: true },
    });
  });

  it('is the shop’s history, the places’, the recipes’, the pictures’, a player’s gear', () => {
    const shop = (h: number, item: string) =>
      event('shop', h, {
        player: 'bob',
        owner: false,
        sagra: null,
        items: [{ ...thing(item), price: 5, bought: true }],
        message: '5',
      });
    const use = (h: number, item: string, answer: string) =>
      event('usePicture', h, {
        player: 'bob',
        owner: false,
        typed: item,
        command: '1',
        answer,
        media: 'photo',
      });
    const profile = event('profile', 2, {
      player: 'bob',
      owner: false,
      company: null,
      level: 5,
      xp: 100,
      progress: null,
      alignment: 'Bene',
      episode: 3,
      recipes: null,
      coins: 10,
      obsession: { item: OLD, count: 2 },
      equipment: { armour: null, amulet: null, weapon: { item: OLD, level: { low: 1, high: 2 } } },
      skills: {},
      effects: [],
      titles: [],
      location: null,
      unread: [],
      message: '4',
      media: null,
    });
    const needs = event('recipe', 3, {
      player: 'bob',
      owner: false,
      name: 'La cena',
      lacking: [{ ...thing(OLD), qty: 1 }],
      held: [],
    });
    const place = event('requirements', 4, {
      place: { name: 'Il Colle', code: 'B2' },
      level: 2,
      items: [thing(OLD)],
      guardians: [],
      met: null,
      message: '5',
    });
    const s = run(
      shop(0, OLD),
      generated(1, { kind: 'utility', name: OLD }),
      use(1, OLD, '11'),
      profile,
      needs,
      place,
      shop(48, NEW),
      generated(49, { kind: 'utility', name: NEW }),
      use(50, NEW, '12'),
      answers(100, 'same')
    );
    const view = linked(s);
    expect(view.shop.seen).toEqual({
      [NEW]: { rarity: 'B1', tags: [], first: '2026-11-06', last: '2026-11-08', days: 2 },
    });
    expect(view.shop.bought).toEqual({ bob: [NEW] });
    expect(shopOf(view, T + 48 * HOUR, 'bob').items).toMatchObject([{ item: NEW, bought: true }]);
    expect(view.catalogue[NEW]?.tags).toEqual(['usabile']);
    expect(view.places['B2']?.items).toMatchObject([{ item: NEW }]);
    expect(recipesOf(view, undefined)['La cena']?.ingredients).toMatchObject([{ item: NEW }]);
    const bob = playerOf(view, 'bob');
    expect(bob?.gear).toEqual({ [NEW]: { slot: 'weapon', level: { low: 1, high: 2 } } });
    expect(bob?.profile).toMatchObject({
      obsession: { item: NEW },
      equipment: { weapon: { item: NEW } },
    });
    expect(statOf(view, 'equipment.weapon.item', 'bob')?.value).toBe(NEW);
    expect(bob?.recipes['La cena']?.items).toEqual([NEW]);
    expect(itemPicturesView(view)).toMatchObject([
      { item: NEW, pictures: [{ at: iso(1) }, { at: iso(50) }] },
    ]);
    // What names no linked item is the state's own.
    expect(view.market).toBe(s.market);
    expect(from(s, drop(101, 'erin', 'una pigna')).creations).toBe(s.creations);
  });

  it('is usable wherever it is held, made so under its new name', () => {
    const s = joined(
      drop(0, 'bob', OLD),
      drop(24, 'carol', NEW),
      generated(30, { kind: 'utility', name: NEW })
    );
    expect(bobs(s)?.tags).toEqual(['usabile']);
  });

  it('is what a recipe gives and gave: found under the name of the day', () => {
    const recipe = generated(0, {
      kind: 'recipe',
      name: 'La torta',
      code: 'L1',
      gained: thing(OLD),
      used: [{ ...thing('una mela'), qty: 1 }],
    });
    const crafts = (h: number, item: string, used: string) =>
      event('recipeMade', h, {
        player: 'bob',
        owner: false,
        used: [{ ...thing(used), qty: 1 }],
        made: { ...thing(item), qty: 1 },
        story: null,
        answer: '9',
      });
    const s = from(
      run(recipe, crafts(1, OLD, 'una mela'), drop(24, 'carol', NEW)),
      answers(100, 'same')
    );
    const view = linked(s);
    expect(creationsOf(view)).toMatchObject([{ name: 'La torta', gives: NEW, gave: OLD }]);
    expect(recipesOf(view, undefined)['La torta']).toMatchObject({
      made: { item: NEW },
      gives: { item: NEW },
    });
    expect(view.discoveries.recipes['La torta']).toMatchObject({ item: NEW });
    // A craft of the new name's is the same recipe's.
    expect(recipeMadeOf(s, [{ item: 'altro' }], { item: NEW })).toBe('La torta');
    // A recipe of a name not known is kept by its item: under the current one.
    const nameless = from(
      run(crafts(1, OLD, 'una mela'), drop(24, 'carol', NEW)),
      answers(100, 'same')
    );
    expect(Object.keys(linked(nameless).discoveries.recipes)).toEqual([NEW]);
  });

  it('is no mismatch of an inventory listed whole, nor of what is worn', () => {
    const start = run(
      lists(0, 'bob', { [OLD]: 2 }, { whole: true }),
      drop(24, 'carol', NEW),
      answers(25, 'same')
    );
    const again = lists(26, 'bob', { [NEW]: 2 }, { whole: true });
    expect(playerOf(from(start, again), 'bob')?.stats_drift).toEqual([]);
    const said = lists(26, 'bob', { [NEW]: 1 }, { whole: true });
    expect(playerOf(from(start, said), 'bob')?.stats_drift).toMatchObject([
      { stat: 'inventory', expected: { [NEW]: 2 }, said: { [NEW]: 1 } },
    ]);

    const slots = (h: number, weapon: string | null) =>
      event('equipment', h, {
        player: 'bob',
        owner: false,
        kind: 'listing',
        equipment: {
          armour: null,
          amulet: null,
          weapon: weapon === null ? null : { item: weapon, level: { low: 1, high: 2 } },
        },
      });
    const worn = from(
      start,
      event('playerTurn', 27, {
        ...drop(27, 'bob', 'una pigna'),
        type: 'loregame.playerTurn',
      })
    );
    const p = playerOf(worn, 'bob');
    const equipped: LoreState = {
      ...worn,
      players: {
        ...worn.players,
        bob: {
          ...(p as NonNullable<typeof p>),
          stats: {
            equipment: {
              value: { armour: null, amulet: null, weapon: null },
              exact: true,
              as_of: iso(0),
            },
          },
        },
      },
    };
    const on = from(equipped, slots(28, OLD));
    const now = from(on, slots(29, NEW));
    expect(playerOf(now, 'bob')?.stats_drift).toMatchObject([{ expected: { weapon: null } }]);
    // Taken off by its new name what was put on by the old; and put back in its slot.
    const off = from(
      on,
      event('equipment', 30, { player: 'bob', owner: false, kind: 'removed', item: NEW })
    );
    expect(statOf(off, 'equipment.weapon', 'bob')).toMatchObject({ value: null, exact: true });
    const back = event('equipment', 31, {
      player: 'bob',
      owner: false,
      kind: 'equipped',
      item: NEW,
      removed: null,
    });
    expect(statOf(from(off, back), 'equipment.weapon', 'bob')).toMatchObject({
      value: { item: NEW, level: { low: 1, high: 2 } },
      exact: true,
    });
  });

  it('is one item a /usa’s text names, by any of its names, once linked', () => {
    const usable = (item: string) => generated(30, { kind: 'utility', name: item });
    const use = event('usePicture', 40, {
      player: 'bob',
      owner: false,
      typed: 'torta alice',
      command: '1',
      answer: '2',
      media: 'photo',
    });
    const open = from(renamed(), usable(OLD), usable(NEW));
    // Two items, as far as anyone can tell: a picture given to the wrong one is worse than none.
    expect(from(open, use).item_pictures).toEqual({});
    expect(Object.keys(from(open, answers(35, 'same'), use).item_pictures)).toEqual([NEW]);
  });

  it('is amended by any of its names: the author of the one creation it has', () => {
    const s = from(
      run(generated(0, { name: OLD, player: 'bob', answer: '3' }), drop(24, 'carol', NEW)),
      answers(25, 'same')
    );
    const amend = (name: string) =>
      event('amendCreation', 26, { kind: 'item', name, player: 'dave', reason: 'theirs' });
    for (const name of [OLD, NEW]) {
      const after = from(s, amend(name));
      expect(Object.keys(after.creations)).toEqual([`${GROUP}/3`]);
      expect(creationOf(linked(after), { kind: 'item', name: NEW })?.author.player).toEqual({
        username: 'dave',
      });
    }
  });
});

describe('what is announced of two names', () => {
  it('is a discovery still, with what it may be, while no one has said', () => {
    const s = run(drop(0, 'bob', OLD));
    const e = drop(24, 'carol', NEW);
    expect(told(s, e)).toMatchObject([
      { type: 'itemsCatalogued' },
      { type: 'discovery', payload: { kind: 'item', name: NEW, maybe: [OLD] } },
      {
        type: 'itemNamesRaised',
        payload: {
          old: OLD,
          new: NEW,
          status: 'open',
          seen: { old: { first: iso(0), last: iso(0) }, new: { first: iso(24), last: iso(24) } },
        },
      },
    ]);
    // A discovery of any other item says nothing of it.
    const other = told(s, drop(24, 'carol', 'una pigna'));
    expect(other.find((a) => a.type === 'discovery')?.payload).not.toHaveProperty('maybe');
    // One told apart in the same breath is none.
    const both = told(s, lists(24, 'carol', { [OLD]: 1, [NEW]: 1 }));
    expect(both.map((a) => a.type)).toEqual(['itemsCatalogued', 'discovery', 'itemNamesSettled']);
    expect(both[1]?.payload).not.toHaveProperty('maybe');
  });

  it('is when the game tells them apart, and the owner’s answer, alone', () => {
    const s = renamed();
    expect(told(s, drop(30, 'bob', OLD))).toMatchObject([
      { type: 'itemNamesSettled', payload: { status: 'different', by: 'evidence' } },
    ]);
    for (const answer of ['same', 'different'] as const) {
      expect(told(s, answers(30, answer))).toMatchObject([
        { type: 'itemNamesAnswered', payload: { status: answer, by: 'owner', before: 'open' } },
      ]);
      const answered = from(s, answers(30, answer));
      expect(types(answered, answers(31, 'open'))).toEqual(['itemNamesAnswered']);
    }
  });

  it('is nothing of a new name of an item known: no discovery, no item catalogued', () => {
    // The owner said so before anyone owned it under its new name.
    const picker = event('ingredients', 24, {
      items: [{ item: NEW, rarity: 'B1', tags: null }],
      message: '5',
    });
    const s = from(run(drop(0, 'bob', OLD), picker), answers(25, 'same'));
    expect(types(s, drop(26, 'carol', NEW))).toEqual([]);
    const shop = event('shop', 27, {
      player: 'bob',
      owner: false,
      sagra: null,
      items: [{ ...thing(NEW), price: 5, bought: false }],
      message: '5',
    });
    const sold = told(s, shop);
    expect(sold).toMatchObject([{ type: 'shopChanged', payload: { new: [NEW] } }]);
    // The same listing again, or any other news, tells nothing of the shop.
    const after = from(s, shop);
    expect(types(after, { ...shop, t: shop.t + 1000 })).toEqual([]);
    expect(types(after, drop(28, 'carol', NEW))).toEqual([]);
  });
});

describe('an old name given to a new item', () => {
  const linkedPair = () =>
    from(
      run(
        generated(0, { name: OLD, player: 'bob', answer: '3' }),
        drop(1, 'bob', OLD),
        drop(24, 'carol', NEW)
      ),
      answers(25, 'same')
    );
  const anew = (h = 48) => generated(h, { name: OLD, player: 'dave', answer: '99' });

  it('takes nothing of what the first had, which is the newer’s for good', () => {
    const before = linkedPair();
    expect(told(before, anew())).toMatchObject([
      { type: 'itemsCatalogued', payload: { items: [{ item: OLD }] } },
      { type: 'created', payload: { name: OLD, author: { player: { username: 'dave' } } } },
      { type: 'itemNamesSettled', payload: { old: NEW, new: OLD, evidence: { rule: 'created' } } },
    ]);
    const s = from(before, anew());
    expect(stateSchema.safeParse(s).success).toBe(true);
    expect(pair(s)).toMatchObject({ status: 'same', joined: iso(48), recreated: { at: iso(48) } });
    // Kept so: the two creations, the first under the name its item has.
    expect(s.creations).toMatchObject({
      [`${GROUP}/3`]: { name: NEW, named: OLD },
      [`${GROUP}/99`]: { name: OLD },
    });
    expect(s.catalogue).toMatchObject({ [NEW]: { first: iso(0) }, [OLD]: { first: iso(48) } });
    expect(Object.keys(s.discoveries.items)).toEqual([NEW]);
    expect(s.last_seen).toEqual({ [NEW]: iso(24) });
    expect(linked(s)).toBe(s);
    // Its first owner discovers it, as any new item.
    expect(told(s, drop(50, 'erin', OLD))).toMatchObject([
      { type: 'discovery', payload: { name: OLD, by: { username: 'erin' } } },
    ]);
    // The answer can no longer change; nor does the same creation told again.
    expect(namesRefused(s, { old: OLD, new: NEW, answer: 'different' })).toContain('for good');
    expect(from(s, forwarded(60, OLD, 48)).names).toBe(s.names);
  });

  it('is told apart by when it was made, for who holds the name', () => {
    const before = linkedPair();
    const links = itemLinksOf(before.names);
    expect(links).toEqual([{ old: OLD, new: NEW, since: iso(24), joined: false }]);
    // Before the state hears of it, a creation later than the new name is another item's.
    expect(currentItemName(links, OLD)).toBe(NEW);
    expect(currentItemName(links, OLD, iso(0))).toBe(NEW);
    expect(currentItemName(links, OLD, T + 48 * HOUR)).toBe(OLD);
    const after = itemLinksOf(from(before, anew()).names);
    expect(after).toEqual([{ old: OLD, new: NEW, since: iso(24), joined: true }]);
    expect(currentItemName(after, OLD)).toBe(OLD);
    expect(currentItemName(after, OLD, iso(0))).toBe(NEW);
    expect(currentItemName(after, OLD, iso(48))).toBe(OLD);
    expect(currentItemName([] as ItemLink[], OLD, iso(0))).toBe(OLD);
  });

  it('is heard of by a creation forwarded, too', () => {
    const before = linkedPair();
    expect(forwardedTells(before, OLD, iso(48))).toBe('item');
    expect(forwardedTells(before, OLD, iso(0))).toBe('known');
    expect(forwardedTells(before, OLD, iso(5))).toBe('made');
    expect(forwardedTells(before, 'un orso', iso(5))).toBe('item');
    const s = from(before, forwarded(50, OLD, 48));
    expect(s.catalogue[OLD]).toMatchObject({ via: 'forwarded', first: iso(48) });
    expect(s.catalogue[NEW]).toMatchObject({ first: iso(0) });
    // Or by a seed of the exports'.
    const seed = event('creations', 60, {
      creations: [
        {
          kind: 'item',
          name: OLD,
          code: 'B1',
          text: null,
          at: iso(48),
          chat: GROUP,
          message: '99',
          author: { player: null, via: 'seen' },
        },
      ],
    });
    const seeded = from(before, seed);
    expect(pair(seeded).joined).toBe(iso(60));
    expect(seeded.creations[`${GROUP}/99`]).toMatchObject({ name: OLD });
  });

  it('keeps the links of the names before it, and what was said of them', () => {
    const third = 'La torta di alice';
    const first = 'la torta  di alice';
    // Renamed twice, then the middle name taken by a new item.
    const s = from(
      run(
        lists(0, 'bob', { [first]: 2 }, { whole: true }),
        drop(10, 'bob', OLD),
        drop(24, 'bob', NEW),
        drop(30, 'dave', third)
      ),
      forwarded(31, OLD, 5),
      answers(40, 'same', first, OLD),
      answers(41, 'same')
    );
    expect(inventoryOfPlayer(linked(s), 'bob')?.items[NEW]).toMatchObject({ qty: 4 });
    const after = from(s, anew());
    expect(itemLinksOf(after.names)).toEqual(
      expect.arrayContaining([
        { old: first, new: NEW, since: iso(10), joined: false },
        { old: OLD, new: NEW, since: iso(24), joined: true },
      ])
    );
    expect(after.names.made).toEqual({ [NEW]: [iso(5)] });
    expect(inventoryOfPlayer(linked(after), 'bob')?.items).toMatchObject({ [NEW]: { qty: 4 } });
    const links = itemLinksOf(after.names);
    expect(currentItemName(links, first)).toBe(NEW);
    // The first name's records are its own still, its link undone.
    const undone = from(after, answers(60, 'different', first, NEW));
    expect(linked(undone).catalogue).toHaveProperty([first]);
    // Each two names of the items there are, one pair.
    const live = after.names.pairs.filter((p) => p.joined === null);
    const keys = live.map((p) => [p.old, p.new].sort().join('\n'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(live.every((p) => p.old !== p.new)).toBe(true);
  });

  it('before its first was seen under the new one, leaves them so too: the game refuses a name taken', () => {
    const s = run(drop(0, 'bob', OLD), generated(12, { name: OLD }), drop(24, 'carol', NEW));
    expect(pair(s)).toMatchObject({ status: 'open', recreated: { at: iso(12) } });
    expect(namesRefused(s, { old: OLD, new: NEW, answer: 'same' })).toContain(
      'a new item was named'
    );
    // Its later sightings may be the new item's.
    expect(pair(from(s, drop(30, 'bob', OLD))).evidence).toBeNull();
    // Equipment is assembled again; and a creation a minute off is the first's own, told by an export.
    const again = generated(12, { kind: 'equipment', name: OLD, gained: thing(OLD) });
    const minute = generated(1 / 60, { name: OLD });
    for (const e of [again, minute])
      expect(pair(run(drop(0, 'bob', OLD), e, drop(24, 'carol', NEW))).recreated).toBeNull();
  });

  it('while no one has said, leaves the two never to be made one', () => {
    const s = from(renamed(), anew());
    expect(namesRefused(s, { old: OLD, new: NEW, answer: 'same' })).toContain(
      'can no longer be told apart'
    );
    expect(reduce(s, answers(50, 'same')).names).toBe(s.names);
    expect(namesRefused(s, { old: OLD, new: NEW, answer: 'different' })).toBeUndefined();
  });
});

describe('the names a state kept before it asked about them', () => {
  const kept = (): LoreState => {
    const s = run(
      drop(0, 'bob', OLD),
      drop(24, 'carol', NEW),
      drop(0, 'bob', 'un vaso'),
      generated(24, { name: 'Un vaso' }),
      drop(0, 'bob', 'una lampada'),
      drop(24, 'bob', 'Una lampada'),
      drop(0, 'bob', 'un ramo'),
      drop(1, 'bob', 'Un ramo', { rarity: 'M1' })
    );
    return { ...s, names: initialItemNames(), last_seen: {} };
  };

  it('are raised once, told apart by what the state and its log tell, none linked', () => {
    const s = { ...kept(), names: namesOf(kept(), iso(200)) };
    expect(s.names.pairs.map((p) => [p.old, p.status, p.raised])).toEqual([
      [OLD, 'open', iso(200)],
      ['un vaso', 'different', iso(200)],
      ['una lampada', 'open', iso(200)],
    ]);
    const log = [
      drop(30, 'bob', 'una lampada'),
      drop(25, 'bob', OLD, { rarity: 'M1' }),
      drop(26, 'carol', NEW),
      drop(5, 'carol', 'un orso'),
      event('ban', 5, { player: 'bob' }),
    ];
    const found = namesInLog(s, log, iso(201), true);
    expect(found.last).toEqual({ 'una lampada': iso(30), [OLD]: iso(25), [NEW]: iso(26) });
    const e = event('namesSeen', 201, { ...found, playback: true });
    expect(e.type).toBe(NAMES_LOG_EVENT);
    const after = from(s, e);
    expect(itemNamesOf(after, { status: 'open' })).toMatchObject([
      { old: OLD, new: NEW, seen: { old: { last: iso(25) }, new: { last: iso(26) } } },
    ]);
    expect(pair(after, 'una lampada', 'Una lampada')).toMatchObject({
      status: 'different',
      by: 'evidence',
      evidence: { rule: 'after', at: iso(30) },
    });
    // The same twice changes nothing; one it cannot read, nothing.
    expect(from(after, e).names).toEqual(after.names);
    expect(from(after, event('namesSeen', 202, { last: 3 })).names).toEqual(after.names);
    expect(itemLinksOf(after.names)).toEqual([]);
    // One never named since: when the game first saw it.
    expect(itemNamesOf(after, { name: 'un vaso' })).toMatchObject([
      { seen: { old: { last: iso(0) } } },
    ]);
  });
});

describe('the pairs a catalogue holds that were never raised', () => {
  it('are, with what the log tells of them alone; those kept stay as they are', () => {
    const [a, b] = ['una torta\ndi mele', 'una tortadi mele'];
    const full = run(
      drop(0, 'bob', OLD),
      drop(24, 'carol', NEW),
      drop(0, 'bob', a),
      drop(24, 'carol', b),
      drop(0, 'bob', 'due\nnoci'),
      drop(24, 'carol', 'duenoci'),
      answers(25, 'same')
    );
    // Kept by a comparison that found the first pair alone.
    const kept = full.names.pairs.slice(0, 1);
    const s: LoreState = { ...full, names: { ...full.names, pairs: kept } };
    expect([holdsUnraised(full), holdsUnraised(s)]).toEqual([false, true]);
    const log = [drop(30, 'bob', 'due\nnoci'), drop(31, 'bob', OLD), drop(32, 'bob', b)];
    const found = namesInLog(s, log, iso(40));
    expect(found.last).toEqual({ 'due\nnoci': iso(30), [b]: iso(32) });
    const after = from(s, event('namesSeen', 40, { ...found, playback: true }));
    expect(after.names.pairs[0]).toEqual(kept[0]);
    expect(after.names.pairs.slice(1)).toMatchObject([
      { old: a, new: b, status: 'open', raised: iso(40) },
      { old: 'due\nnoci', status: 'different', evidence: { rule: 'after', at: iso(30) } },
    ]);
    expect(holdsUnraised(after)).toBe(false);
  });
});

describe('what the owner is told of the pairs raised', () => {
  it('is each, with when it was seen', () => {
    const [one] = itemNamesOf(renamed());
    if (one === undefined) throw new Error('no pair');
    expect(raisedText([one])).toBe(
      [
        'Two item names look alike: one item renamed, or two items?',
        `- “${OLD}” (first seen 2026-11-06, last 2026-11-06) and “${NEW}” (first seen 2026-11-07) [B1]`,
        'They count as different items until you answer (answerItemNames: same, or different).',
      ].join('\n')
    );
    const never = { ...one, seen: { ...one.seen, old: { first: iso(0), last: null } } };
    expect(raisedText([one, never])).toMatch(
      /^2 pairs of item names .*never named by the game\)/su
    );
  });
});
