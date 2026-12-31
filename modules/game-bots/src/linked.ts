/**
 * The state of `loregame-state` read with the owner's links between item names applied
 * (docs/game-bots.md §6.10, src/item-names.ts): every item under the name it has now, what each of
 * its names has joined. Every query and announcement answers from it. Pure, and never kept: the
 * state holds each name's records apart, so that a link undone separates them exactly.
 *
 * - **Without a link, the state itself,** the same object, at no cost. With some, each part that names
 *   no linked item is the state's own, and one that does is worked out once.
 * - **The earliest wins** where a thing happened once (first seen, discovered, first owned in a
 *   group), the newest name's word where the bot tells it anew (rarity, tags, a level range).
 * - **A holding is counted once** (`joinedInventory`): what the bot says is held under the newer name
 *   is all of the item, and what was lost under it came out of what the older had.
 * - **A creation keeps the name it was made under** beside the current one (`named`, `gave`).
 *
 * The same joining makes the records of an old name the newer's for good (`joinedState`), once a new
 * item has taken the old name.
 */
import { type Creations, ITEM_KINDS } from '#src/creations.ts';
import { type Discoveries, joinedDiscovery } from '#src/discoveries.ts';
import { itemLinksOf, type ItemNames } from '#src/item-names.ts';
import { type ItemPictures, USABLE_TAG } from '#src/item-pictures.ts';
import {
  type Catalogued,
  type Holding,
  type Inventory,
  type LoreState,
  type Player,
} from '#src/loregame-state.ts';
import { type Stats } from '#src/stats.ts';

/** The links in force: each old name's current one, and each current name's, the oldest first. */
export interface Links {
  readonly now: ReadonlyMap<string, string>;
  readonly all: ReadonlyMap<string, readonly string[]>;
}

const NONE: Links = { now: new Map(), all: new Map() };

/** The links that make each of `pairs` (an old name, the one it was given) one item, in order. */
function linksFrom(pairs: readonly { old: string; new: string; since: string }[]): Links {
  if (pairs.length === 0) return NONE;
  const next = new Map(pairs.map((p) => [p.old, p.new]));
  const now = new Map<string, string>();
  for (const old of next.keys()) {
    let name = old;
    for (let i = 0; i < pairs.length && next.has(name); i += 1) name = next.get(name) as string;
    now.set(old, name);
  }
  const all = new Map<string, string[]>();
  for (const p of [...pairs].sort((a, b) => Date.parse(a.since) - Date.parse(b.since))) {
    const name = now.get(p.old) as string;
    all.set(name, [...(all.get(name) ?? []), p.old]);
  }
  for (const [name, olds] of all) olds.push(name);
  return { now, all };
}

/** The links last worked out, each by its pairs: the same links are the same object. */
const LINKS_KEPT = 20;
const kept = new Map<string, Links>();
const linksOfPairs = new WeakMap<ItemNames['pairs'], Links>();

/** The links in force of the pairs answered `same`; the same object while they are the same. */
export function nameLinksOf(names: ItemNames): Links {
  let links = linksOfPairs.get(names.pairs);
  if (links === undefined) {
    const live = itemLinksOf(names).filter((l) => !l.joined);
    const key = JSON.stringify(live);
    links = kept.get(key) ?? linksFrom(live);
    kept.delete(key);
    kept.set(key, links);
    if (kept.size > LINKS_KEPT) kept.delete(kept.keys().next().value as string);
    linksOfPairs.set(names.pairs, links);
  }
  return links;
}

/** The name an item has now, by any it had. */
export const nameNow = (links: Links, name: string): string => links.now.get(name) ?? name;

/** What each part of a state is with links applied, by the links and the part itself. */
const parts = new WeakMap<Links, WeakMap<object, object>>();
function once<T extends object>(links: Links, part: T, f: () => T): T {
  let by = parts.get(links);
  if (by === undefined) {
    by = new WeakMap();
    parts.set(links, by);
  }
  const was = by.get(part) as T | undefined;
  if (was !== undefined) return was;
  const made = f();
  by.set(part, made);
  return made;
}

const ownOf = <V>(record: Readonly<Record<string, V>>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** A record of `entries`, each an own property whatever its key (`__proto__`). */
function recordOf<V>(entries: Iterable<readonly [string, V]>): Record<string, V> {
  const out: Record<string, V> = {};
  for (const [key, value] of entries)
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return out;
}

/** Whether a record is of an old name. */
const hasOld = (links: Links, record: Readonly<Record<string, unknown>>): boolean => {
  for (const old of links.now.keys()) if (Object.hasOwn(record, old)) return true;
  return false;
};

/** `record`, by item, with those of one item joined, the oldest name's first (`join`). */
function byItem<V>(
  links: Links,
  record: Record<string, V>,
  join: (all: V[]) => V
): Record<string, V> {
  if (!hasOld(links, record)) return record;
  const out = new Map<string, V>();
  for (const [name, v] of Object.entries(record)) {
    const now = nameNow(links, name);
    if (out.has(now)) continue;
    const names = links.all.get(now);
    out.set(
      now,
      names === undefined
        ? v
        : join(names.flatMap((n) => (Object.hasOwn(record, n) ? [record[n] as V] : [])))
    );
  }
  return recordOf(out);
}

/** `list`, each item of it under its current name; `list` itself if none changes. */
function named<T extends { item: string }>(links: Links, list: T[]): T[] {
  if (!list.some((x) => links.now.has(x.item))) return list;
  return list.map((x) => (links.now.has(x.item) ? { ...x, item: nameNow(links, x.item) } : x));
}

const latest = <V>(all: V[]): V => all[all.length - 1] as V;
/** The earlier and the later of two times (ISO), as they are written. */
const early = (a: string, b: string): string => (Date.parse(b) < Date.parse(a) ? b : a);
const late = (a: string, b: string): string => (Date.parse(b) > Date.parse(a) ? b : a);

/** The catalogue's entries of one item: first seen as the earliest, told as the newest name was. */
function joinedEntry(all: Catalogued[]): Catalogued {
  const first = all.reduce((a, c) => (Date.parse(c.first) < Date.parse(a.first) ? c : a));
  // A name only forwarded tells no tags: the newest the game named is the one told last.
  const told =
    all.findLast((c) => c.seen !== null && c.rarity !== '') ??
    all.findLast((c) => c.rarity !== '') ??
    latest(all);
  const seen = all.reduce<string | null>(
    (a, c) => (c.seen === null ? a : a === null ? c.seen : early(a, c.seen)),
    null
  );
  // Made usable once, under whichever name, it stays so.
  const usable = all.some((c) => c.tags.includes(USABLE_TAG)) && !told.tags.includes(USABLE_TAG);
  const tags = usable ? [...told.tags, USABLE_TAG] : told.tags;
  return { rarity: told.rarity, tags, first: first.first, via: first.via, seen };
}

/**
 * The inventory with each item's names one holding. The names follow one another in time: the
 * newest's records are the latest. What the bot says is held under a name (`told`) is all of the item
 * there is then, so what the names before it had counts no more; what is lost under a name that
 * did not have it (`owed`) comes out of what they had; what is gained adds up.
 */
export function joinedInventory(links: Links, inv: Inventory): Inventory {
  if (!hasOld(links, inv.items)) return inv;
  const joined = new Map<string, Holding>();
  const told = new Map<string, string>();
  for (const [now, names] of links.all) {
    if (!names.some((n) => n !== now && Object.hasOwn(inv.items, n))) continue;
    let qty = 0;
    let exact: boolean | undefined;
    let base: Holding | undefined;
    let date: string | null = null;
    for (const [i, name] of names.entries()) {
      const h = ownOf(inv.items, name);
      const aside = inv.aside === undefined ? undefined : ownOf(inv.aside, name);
      // A listing's holding is told, whatever was lost of it since.
      const at = aside?.told ?? (h?.via === 'listing' ? h.date : null);
      if (at !== null) told.set(now, at);
      if (at !== null && i > 0) {
        qty = 0;
        exact = true;
      }
      const owed = aside?.owed ?? 0;
      if (owed > qty) exact = false;
      qty = Math.max(0, qty - owed);
      if (h === undefined) continue;
      qty += h.qty;
      exact = exact === undefined ? h.exact : exact && h.exact;
      if (h.date !== null) date = date === null ? h.date : late(date, h.date);
      const level = h.level ?? base?.level;
      base = { ...h, rarity: h.rarity ?? base?.rarity ?? null };
      if (level !== undefined) base.level = level;
    }
    if (base !== undefined) joined.set(now, { ...base, qty, exact: exact ?? false, date });
  }
  const items = new Map<string, Holding>();
  for (const [name, h] of Object.entries(inv.items)) {
    const now = nameNow(links, name);
    if (!items.has(now)) items.set(now, joined.get(now) ?? h);
  }
  const { aside, ...rest } = inv;
  const next: Inventory = {
    ...rest,
    items: recordOf(items),
    held: [...items.values()].filter((h) => h.qty > 0).length,
  };
  if (aside === undefined) return next;
  const left = new Map(Object.entries(aside).filter(([n]) => !links.now.has(n) && !joined.has(n)));
  for (const [now, at] of told) left.set(now, { told: at, owed: 0 });
  return { ...next, aside: recordOf(left) };
}

/** What a player wears or is obsessed with, as a profile's `equipment` and `obsession` tell it. */
interface Worn {
  equipment: NonNullable<Player['profile']>['equipment'];
  obsession: NonNullable<Player['profile']>['obsession'];
}

function wornNow(links: Links, worn: Worn['equipment']): Worn['equipment'] {
  const of = <T extends { item: string } | null>(w: T): T =>
    w !== null && links.now.has(w.item) ? { ...w, item: nameNow(links, w.item) } : w;
  const next = { armour: of(worn.armour), amulet: of(worn.amulet), weapon: of(worn.weapon) };
  const same =
    next.armour === worn.armour && next.amulet === worn.amulet && next.weapon === worn.weapon;
  return same ? worn : next;
}

const obsessedNow = (links: Links, o: Worn['obsession']): Worn['obsession'] =>
  o !== null && links.now.has(o.item) ? { ...o, item: nameNow(links, o.item) } : o;

/** A player's stats with what they wear and are obsessed with under its current name. */
export function statsNow(links: Links, stats: Stats): Stats {
  let next = stats;
  const put = (stat: string, f: (v: never) => unknown): void => {
    const s = ownOf(stats, stat);
    if (s?.value == null) return;
    const value = f(s.value as never);
    if (value !== s.value) next = { ...next, [stat]: { ...s, value } };
  };
  put('equipment', (v: Worn['equipment']) => wornNow(links, v));
  put('obsession', (v: Worn['obsession']) => obsessedNow(links, v));
  return next;
}

/** A player with every item of theirs under its current name; the player themselves if none changes. */
function playerNow(links: Links, p: Player): Player {
  const next = { ...p };
  next.inventory = joinedInventory(links, p.inventory);
  const { listing } = p;
  if (listing !== null) {
    const { items } = joinedInventory(links, { held: 0, listed: null, items: listing.items });
    if (items !== listing.items) next.listing = { ...listing, items };
  }
  next.gear = byItem(links, p.gear, latest);
  const { profile } = p;
  if (profile !== null) {
    const equipment = wornNow(links, profile.equipment);
    const obsession = obsessedNow(links, profile.obsession);
    if (equipment !== profile.equipment || obsession !== profile.obsession)
      next.profile = { ...profile, equipment, obsession };
  }
  next.stats = statsNow(links, p.stats);
  const lacks = Object.values(p.recipes).some((r) => r.items?.some((i) => links.now.has(i)));
  if (lacks)
    next.recipes = recordOf(
      Object.entries(p.recipes).map(([name, r]) => [
        name,
        { ...r, items: r.items?.map((i) => nameNow(links, i)) ?? null },
      ])
    );
  const same = (Object.keys(next) as (keyof Player)[]).every((k) => next[k] === p[k]);
  return same ? p : next;
}

/** The creations, each item's under its current name, the one it was made under beside it. */
function creationsNow(links: Links, all: Creations): Creations {
  let changed = false;
  const next = Object.entries(all).map(([id, c]) => {
    const name = c.name !== null && ITEM_KINDS.has(c.kind) ? nameNow(links, c.name) : c.name;
    const gives = c.gives == null ? c.gives : nameNow(links, c.gives);
    if (name === c.name && gives === c.gives) return [id, c] as const;
    changed = true;
    const now = { ...c, name };
    if (name !== c.name && c.name !== null) now.named = c.named ?? c.name;
    if (gives !== c.gives && c.gives != null) {
      now.gives = gives;
      now.gave = c.gave ?? c.gives;
    }
    return [id, now] as const;
  });
  return changed ? recordOf(next) : all;
}

function discoveriesNow(links: Links, d: Discoveries): Discoveries {
  const items = byItem(links, d.items, joinedDiscovery);
  let recipes = d.recipes;
  if (Object.values(d.recipes).some((r) => links.now.has(r.item))) {
    const out = new Map<string, Discoveries['recipes'][string]>();
    for (const [key, r] of Object.entries(d.recipes)) {
      const now = { ...r, item: nameNow(links, r.item) };
      // One not known by its name is kept by the item it gave.
      const name = r.recipe === null && key === r.item ? now.item : key;
      const was = out.get(name);
      if (was === undefined || Date.parse(now.at) < Date.parse(was.at)) out.set(name, now);
    }
    recipes = recordOf(out);
  }
  return items === d.items && recipes === d.recipes ? d : { items, recipes };
}

function shopNow(links: Links, shop: LoreState['shop']): LoreState['shop'] {
  const bought = Object.values(shop.bought).some((all) => all.some((i) => links.now.has(i)))
    ? recordOf(
        Object.entries(shop.bought).map(([who, all]) => [
          who,
          [...new Set(all.map((i) => nameNow(links, i)))],
        ])
      )
    : shop.bought;
  const items = named(links, shop.items);
  const seen = byItem(links, shop.seen, (all) => {
    const { rarity, tags } = latest(all);
    const first = all.map((x) => x.first).sort()[0] as string;
    const last = latest(all.map((x) => x.last).sort());
    // The day it was renamed, on sale under both, is one.
    const days = all.reduce(
      (n, x, i) => n + x.days - (i > 0 && all[i - 1]?.last === x.first ? 1 : 0),
      0
    );
    return { rarity, tags, first, last, days };
  });
  return items === shop.items && bought === shop.bought && seen === shop.seen
    ? shop
    : { ...shop, items, bought, seen };
}

/** `record` with each of its values as `f` gives it; `record` itself if `f` changes none. */
function mapped<V>(record: Record<string, V>, f: (v: V) => V): Record<string, V> {
  const next = Object.entries(record).map(([k, v]) => [k, f(v)] as const);
  return next.every(([k, v]) => v === record[k]) ? record : recordOf(next);
}

/** `s` with every item under the name `links` give it, what its names have joined. */
export function joinedState(s: LoreState, links: Links): LoreState {
  const catalogue = once(links, s.catalogue, () => byItem(links, s.catalogue, joinedEntry));
  // Made usable under its newest name, it is so wherever it is held under an older.
  const usable = [...links.all.keys()].filter((name) =>
    ownOf(catalogue, name)?.tags.includes(USABLE_TAG)
  );
  const inventoryNow = (inv: Inventory): Inventory => {
    const lacks = usable.filter((n) => ownOf(inv.items, n)?.tags.includes(USABLE_TAG) === false);
    if (lacks.length === 0) return inv;
    return {
      ...inv,
      items: recordOf(
        Object.entries(inv.items).map(([n, h]) => [
          n,
          lacks.includes(n) ? { ...h, tags: [...h.tags, USABLE_TAG] } : h,
        ])
      ),
    };
  };
  return {
    ...s,
    catalogue,
    inventory: inventoryNow(once(links, s.inventory, () => joinedInventory(links, s.inventory))),
    players: mapped(s.players, (p) => {
      const now = once(links, p, () => playerNow(links, p));
      const inventory = inventoryNow(now.inventory);
      return inventory === now.inventory ? now : { ...now, inventory };
    }),
    places: once(links, s.places, () =>
      mapped(s.places, (p) => {
        const items = named(links, p.items);
        return items === p.items ? p : { ...p, items };
      })
    ),
    shop: once(links, s.shop, () => shopNow(links, s.shop)),
    recipes: once(links, s.recipes, () =>
      mapped(s.recipes, (r) => {
        const ingredients = named(links, r.ingredients);
        const made = r.made === null ? null : (named(links, [r.made])[0] ?? null);
        return ingredients === r.ingredients && made === r.made ? r : { ...r, ingredients, made };
      })
    ),
    creations: once(links, s.creations, () => creationsNow(links, s.creations)),
    discoveries: once(links, s.discoveries, () => discoveriesNow(links, s.discoveries)),
    item_pictures: once(links, s.item_pictures, () => picturesNow(links, s.item_pictures)),
  };
}

const picturesNow = (links: Links, all: ItemPictures): ItemPictures =>
  byItem(links, all, (of) => ({
    pictures: of
      .flatMap((x) => x.pictures)
      .sort((a, b) => Date.parse(a.media.source.at) - Date.parse(b.media.source.at)),
  }));

/** The state with one old name's records the newer's for good: its link, applied to what is kept. */
export const joinedForGood = (s: LoreState, old: string, now: string): LoreState =>
  joinedState(s, linksFrom([{ old, new: now, since: '' }]));

const views = new WeakMap<LoreState, LoreState>();

/** The state as every query and announcement reads it: `s` itself while no name is linked. */
export function linked<S extends LoreState>(s: S): S {
  const links = nameLinksOf(s.names);
  if (links.now.size === 0) return s;
  let view = views.get(s);
  if (view === undefined) {
    view = joinedState(s, links);
    views.set(s, view);
    // A view read again is itself: its names are the current ones already.
    views.set(view, view);
  }
  return view as S;
}
