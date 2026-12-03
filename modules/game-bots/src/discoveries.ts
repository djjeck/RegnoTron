/**
 * Who discovered what this season (#22, docs/game-bots.md §6.6): the moment a thing first turns up
 * in the game, not the moment it was created (that one is `creations`, src/creations.ts). Pure.
 *
 * - **An item is discovered by its first owner,** whoever that is, whatever its rarity: by its
 *   first drop for anyone, its author included (a turn's gain, an item a used one found, a
 *   level-up's reward), its first sighting in anyone's inventory listing, its first craft, its first
 *   purchase (the buyer), or its first gift (the giver, who owned it already; the receiver never is
 *   the first). A shop's listing, a generator's outcome or a place's requirements name it, but own
 *   it for no one: no discovery.
 * - **A recipe is discovered** the first time anyone crafts it: the recipe, as the state knows it by
 *   what it took or gave (`recipeMadeOf`; the bot's answer names none), the item it gave, and its
 *   story, the bot's `e …` line.
 * - **Each kept once,** by the item's exact name, or the recipe's (else, unknown, the item it gave):
 *   the earliest discovery wins, so a replay out of order keeps the first.
 * - **By whom:** their Telegram id and username, as the event named them (the owner's, theirs); one
 *   known by username alone gets their id when the state links the two (`linkedDiscoverers`).
 *
 * Items and recipes are named by players, anything, `__proto__` included: kept in maps by own keys.
 */
import { z } from 'zod';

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

const by = z
  .object({
    id: z.string().nullable().describe('Their Telegram id, once known'),
    name: z.string().nullable().describe('Their username, as the event named them'),
  })
  .describe('Who discovered it');

export const itemDiscoverySchema = z.object({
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
      "The game's place it happened at (#24): a drop's turn's, else the player's as the state knew it then; none if not known"
    ),
});
export type ItemDiscovery = z.infer<typeof itemDiscoverySchema>;

export const recipeDiscoverySchema = itemDiscoverySchema.omit({ via: true }).extend({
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

/** The discoveries with `items` discovered (each its name and how), unless known earlier. */
export function withItemsFound(
  d: Discoveries,
  items: readonly { item: string; via: DiscoveryVia }[],
  found: Omit<ItemDiscovery, 'via'>
): Discoveries {
  let next = d.items;
  for (const i of items) next = withEarliest(next, i.item, { ...found, via: i.via });
  return next === d.items ? d : { ...d, items: next };
}

/** The discoveries with a recipe crafted (`r`), unless known earlier: by its name, else its item. */
export function withRecipeFound(d: Discoveries, r: RecipeDiscovery): Discoveries {
  const next = withEarliest(d.recipes, r.recipe ?? r.item, r);
  return next === d.recipes ? d : { ...d, recipes: next };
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

/** The discoveries with those by `name` alone (any case) given `id`, now that the state links them. */
export function linkedDiscoverers(d: Discoveries, id: string, name: string): Discoveries {
  const lower = name.toLowerCase();
  const link = <D extends { by: { id: string | null; name: string | null } }>(
    all: Record<string, D>
  ): Record<string, D> => {
    let next = all;
    for (const [k, x] of Object.entries(all))
      if (x.by.id === null && x.by.name?.toLowerCase() === lower)
        next = withKey(next, k, { ...x, by: { ...x.by, id } });
    return next;
  };
  const items = link(d.items);
  const recipes = link(d.recipes);
  return items === d.items && recipes === d.recipes ? d : { items, recipes };
}

/** A discovery as a consumer reads it: its kind and name, and the discoverer's latest username. */
export type DiscoveryView =
  | ({ kind: 'item'; name: string } & ItemDiscovery)
  | ({ kind: 'recipe'; name: string } & RecipeDiscovery);

/** What `discoveriesOf` filters by: each optional. */
export interface DiscoveriesFilter {
  kind?: 'item' | 'recipe' | undefined;
  /** At or after (ISO). */
  since?: string | undefined;
  /** The discoverer: their id, or username in any case. */
  player?: string | undefined;
}

/**
 * Every discovery, the earliest first, each its discoverer's username the latest `nameOf` knows
 * by their id; filtered by kind, time and discoverer.
 */
export function discoveriesOf(
  d: Discoveries,
  nameOf: (id: string) => string | undefined,
  filter: DiscoveriesFilter = {}
): DiscoveryView[] {
  const named = <D extends { by: { id: string | null; name: string | null } }>(x: D): D => {
    const latest = x.by.id === null ? undefined : nameOf(x.by.id);
    return latest === undefined || latest === x.by.name
      ? x
      : { ...x, by: { ...x.by, name: latest } };
  };
  const all: DiscoveryView[] = [
    ...(filter.kind === 'recipe'
      ? []
      : Object.entries(d.items).map(([name, x]) => ({ kind: 'item' as const, name, ...named(x) }))),
    ...(filter.kind === 'item'
      ? []
      : Object.entries(d.recipes).map(([name, x]) => ({
          kind: 'recipe' as const,
          name,
          ...named(x),
        }))),
  ];
  const from = filter.since === undefined ? undefined : Date.parse(filter.since);
  const who = filter.player?.toLowerCase();
  return all
    .filter(
      (x) =>
        (from === undefined || Date.parse(x.at) >= from) &&
        (who === undefined || x.by.id === filter.player || x.by.name?.toLowerCase() === who)
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.name.localeCompare(b.name));
}
