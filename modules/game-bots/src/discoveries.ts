/**
 * Who discovered what this season (docs/game-bots.md §6.6): the moment a thing first turns up in
 * the game, not the moment it was created (that one is `creations`, src/creations.ts). Pure.
 *
 * - **An item is discovered by its first owner,** whoever that is, whatever its rarity: by its
 *   first drop for anyone, its author included (a turn's gain, an item a used one found, a
 *   level-up's reward), its first sighting in anyone's inventory listing, its first craft, its first
 *   purchase (the buyer), or its first gift (the giver, who owned it already; the receiver never is
 *   the first). A shop's listing, a generator's outcome, a place's requirements or a recipe's
 *   ingredient picker name it, but own it for no one: no discovery.
 * - **Its first ownership in a group chat** (`group`, `isGroupChat`), by the same rules: the
 *   discovery itself when it happened in a group; for one in a private chat, none until the item's
 *   first ownership in a group, which no later one moves.
 * - **A recipe is discovered** the first time anyone crafts it: the recipe, as the state knows it by
 *   what it took or gave (`recipeMadeOf`; the bot's answer names none), the item it gave, and its
 *   story, the bot's `e …` line.
 * - **Each kept once,** by the item's exact name, or the recipe's (else, unknown, the item it gave):
 *   the earliest discovery wins, and so does the earliest group ownership, so a replay out of order
 *   keeps the first.
 * - **By whom:** a player reference (src/player-ref.ts), their id, else their username alone; one
 *   known by username alone is known by their id instead once the state links the two
 *   (`linkedDiscoverers`).
 *
 * Items and recipes are named by players, anything, `__proto__` included: kept in maps by own keys.
 */
import { z } from 'zod';
import { isUsername, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';

/** How an item was discovered. */
export const DISCOVERY_VIA = [
  'drop',
  'level-up',
  'inventory',
  'craft',
  'purchase',
  'gift',
] as const;
export type DiscoveryVia = (typeof DISCOVERY_VIA)[number];

const by = playerRefSchema
  .nullable()
  .describe(
    'Who discovered it: their id, else their username until their id is known; none if not known'
  );

/**
 * Whether `chat` is a group chat, as the state names chats: a Telegram chat by a negative id (a
 * group's, a supergroup's), or an IRC channel (`#…`). A private chat is a `@username` or a positive
 * id; none, a chat not told, is no group.
 */
export function isGroupChat(chat: string | null): boolean {
  return chat !== null && (/^-\d+$/.test(chat) || chat.startsWith('#'));
}

/** An item's ownership, as a discovery tells it. */
export const itemOwnershipSchema = z.object({
  at: z.string().describe('When'),
  by,
  via: z
    .enum(DISCOVERY_VIA)
    .describe(
      "How its first owner came by it: a drop, a level-up, an inventory, a craft, a purchase (the buyer's), a gift (the giver's)"
    ),
  chat: z.string().nullable().describe('Where'),
  message: z.string().nullable().describe("The bot's message that told it"),
  place: z
    .object({ name: z.string(), code: z.string() })
    .nullable()
    .optional()
    .describe(
      "The game's place it happened at: a drop's turn's, else the player's as the state knew it then; none if not known"
    ),
});
export type ItemOwnership = z.infer<typeof itemOwnershipSchema>;

export const itemDiscoverySchema = itemOwnershipSchema.extend({
  group: itemOwnershipSchema
    .nullable()
    .describe(
      'Its first ownership in a group chat, by the same rules: the discovery itself if it happened in one; none if every ownership so far was in a private chat'
    ),
});
export type ItemDiscovery = z.infer<typeof itemDiscoverySchema>;

export const recipeDiscoverySchema = itemOwnershipSchema.omit({ via: true }).extend({
  recipe: z.string().nullable().describe('The recipe, as the state knows it; none if not known'),
  item: z.string().describe('The item it gave'),
  rarity: z.string().describe("The item's rarity"),
  story: z.string().nullable().describe("The bot's story of it (its `e …` line); none if not read"),
});
export type RecipeDiscovery = z.infer<typeof recipeDiscoverySchema>;

export const discoveriesSchema = z.object({
  items: z.record(z.string(), itemDiscoverySchema).describe('Each item, by its exact name'),
  recipes: z
    .record(z.string(), recipeDiscoverySchema)
    .describe("Each recipe, by its name (else, unknown, the item it gave's)"),
});
export type Discoveries = z.infer<typeof discoveriesSchema>;

export const initialDiscoveries = (): Discoveries => ({ items: {}, recipes: {} });

const ownOf = <V>(record: Record<string, V>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** `record` with `key` set to `value`, as an own property whatever the key (`__proto__`). */
function withKey<V>(record: Record<string, V>, key: string, value: V): Record<string, V> {
  const next = { ...record };
  Object.defineProperty(next, key, { value, enumerable: true, writable: true, configurable: true });
  return next;
}

/** `all` with `d` kept for `key`, unless one as early or earlier is kept already. */
function withEarliest<D extends { at: string }>(
  all: Record<string, D>,
  key: string,
  d: D
): Record<string, D> {
  if (key === '') return all;
  const was = ownOf(all, key);
  return was !== undefined && Date.parse(was.at) <= Date.parse(d.at) ? all : withKey(all, key, d);
}

/** The earlier of two ownerships, `a` at the same time; none if neither. */
const earliestOf = <D extends { at: string }>(a: D | null, b: D | null): D | null =>
  a === null || (b !== null && Date.parse(b.at) < Date.parse(a.at)) ? b : a;

/**
 * `all` with an ownership of the item `key`: its discovery, unless one as early or earlier is kept
 * already; its first ownership in a group, if this one is in a group, unless one as early or
 * earlier is kept already.
 */
function withOwned(
  all: Record<string, ItemDiscovery>,
  key: string,
  o: ItemOwnership
): Record<string, ItemDiscovery> {
  if (key === '') return all;
  const was = ownOf(all, key);
  const inGroup = isGroupChat(o.chat) ? o : null;
  if (was === undefined) return withKey(all, key, { ...o, group: inGroup });
  // A discovery kept before game-bots 0.76.0 has no `group`: none known here, and its migration,
  // after the earlier ones, gives it from what the state holds.
  const wasGroup = was.group ?? null;
  const group = earliestOf(wasGroup, inGroup);
  if (Date.parse(was.at) <= Date.parse(o.at))
    return group === wasGroup ? all : withKey(all, key, { ...was, group });
  return withKey(all, key, { ...o, group });
}

/**
 * The discoveries with `items` owned (each its name and how): each discovered, unless known
 * earlier, and owned in a group, if `found` is in a group chat, unless known earlier.
 */
export function withItemsFound(
  d: Discoveries,
  items: readonly { item: string; via: DiscoveryVia }[],
  found: Omit<ItemOwnership, 'via'>
): Discoveries {
  let next = d.items;
  for (const i of items) next = withOwned(next, i.item, { ...found, via: i.via });
  return next === d.items ? d : { ...d, items: next };
}

/** The discoveries of one item by each name it had, as one: its earliest, and its earliest in a group. */
export function joinedDiscovery(all: ItemDiscovery[]): ItemDiscovery {
  const first = all.reduce((a, d) => (Date.parse(d.at) < Date.parse(a.at) ? d : a));
  const group = all.reduce<ItemOwnership | null>((a, d) => earliestOf(a, d.group), null);
  return { ...first, group };
}

/** The discoveries with a recipe crafted (`r`), unless known earlier: by its name, else its item. */
export function withRecipeFound(d: Discoveries, r: RecipeDiscovery): Discoveries {
  const next = withEarliest(d.recipes, r.recipe ?? r.item, r);
  return next === d.recipes ? d : { ...d, recipes: next };
}

/**
 * The discoveries with each item's kept without a group ownership (game-bots 0.76.0's migration)
 * given one: the discovery itself if it happened in a group chat, else the earliest of `inGroups`,
 * the item's ownerships in a group the state still keeps, else none. One with a group ownership is
 * kept as it is.
 */
export function withGroupsKnown(
  d: Discoveries,
  inGroups: readonly { item: string; owned: ItemOwnership }[]
): Discoveries {
  const known = new Map<string, ItemOwnership>();
  for (const { item, owned } of inGroups) {
    const was = known.get(item);
    if (isGroupChat(owned.chat) && (was === undefined || Date.parse(owned.at) < Date.parse(was.at)))
      known.set(item, owned);
  }
  let next = d.items;
  for (const [item, x] of Object.entries(d.items)) {
    // Kept without one, or none known when an earlier migration recorded it.
    if ((x.group ?? null) !== null) continue;
    const { group: _, ...o } = x;
    const group = isGroupChat(o.chat) ? o : (known.get(item) ?? null);
    if (group !== null || x.group !== null) next = withKey(next, item, { ...o, group });
  }
  return next === d.items ? d : { ...d, items: next };
}

/** The discoveries at or after `since` (ISO; none: every one): a new season's start drops the rest. */
export function foundSince(d: Discoveries, since: string | null): Discoveries {
  if (since === null) return d;
  const from = Date.parse(since);
  const keep = <D extends { at: string }>(all: Record<string, D>): Record<string, D> => {
    const kept = Object.entries(all).filter(([, x]) => Date.parse(x.at) >= from);
    return kept.length === Object.keys(all).length
      ? all
      : kept.reduce((m, [k, x]) => withKey(m, k, x), {} as Record<string, D>);
  };
  const items = keep(d.items);
  const recipes = keep(d.recipes);
  return items === d.items && recipes === d.recipes ? d : { items, recipes };
}

/**
 * The discoveries with each discoverer, an item's group ownership's too, the person `swap` gives
 * for them: `d` itself if `swap` gives each the reference it was handed.
 */
export function withDiscoverers(
  d: Discoveries,
  swap: (r: PlayerRef | null) => PlayerRef | null
): Discoveries {
  const linked = <D extends { by: PlayerRef | null }>(x: D): D => {
    const by = swap(x.by);
    return by === x.by ? x : { ...x, by };
  };
  const link = <D>(all: Record<string, D>, of: (x: D) => D): Record<string, D> => {
    let next = all;
    for (const [k, x] of Object.entries(all)) {
      const y = of(x);
      if (y !== x) next = withKey(next, k, y);
    }
    return next;
  };
  const items = link(d.items, (x) => {
    const y = linked(x);
    const group = x.group === null ? null : linked(x.group);
    return group === x.group ? y : { ...y, group };
  });
  const recipes = link(d.recipes, linked);
  return items === d.items && recipes === d.recipes ? d : { items, recipes };
}

/**
 * The discoveries with those by `username` alone (any case) by `id` instead, now that the state
 * knows it: the username swapped for the id, an item's group ownership's too.
 */
export const linkedDiscoverers = (d: Discoveries, id: string, username: string): Discoveries =>
  withDiscoverers(d, (r) => (isUsername(r, username) ? { id } : r));

/** A discovery as a consumer reads it: its kind and name, its discoverer by reference. */
export type DiscoveryView =
  | ({ kind: 'item'; name: string } & ItemDiscovery)
  | ({ kind: 'recipe'; name: string } & RecipeDiscovery);

/** What `discoveriesOf` filters by: each optional. */
export interface DiscoveriesFilter {
  kind?: 'item' | 'recipe' | undefined;
  /** At or after (ISO). */
  since?: string | undefined;
  /**
   * The discoverer: their id, or the username they are kept by in any case (`loregame-state`
   * resolves a username the people directory knows to its id before asking).
   */
  player?: string | undefined;
}

/** Every discovery, the earliest first, filtered by kind, time and discoverer. */
export function discoveriesOf(d: Discoveries, filter: DiscoveriesFilter = {}): DiscoveryView[] {
  const all: DiscoveryView[] = [
    ...(filter.kind === 'recipe'
      ? []
      : Object.entries(d.items).map(([name, x]) => ({ kind: 'item' as const, name, ...x }))),
    ...(filter.kind === 'item'
      ? []
      : Object.entries(d.recipes).map(([name, x]) => ({ kind: 'recipe' as const, name, ...x }))),
  ];
  const from = filter.since === undefined ? undefined : Date.parse(filter.since);
  const who = filter.player;
  return all
    .filter(
      (x) =>
        (from === undefined || Date.parse(x.at) >= from) &&
        (who === undefined || x.by?.id === who || isUsername(x.by, who))
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.name.localeCompare(b.name));
}
