/**
 * What a complete look at the ingredient menu tells of the catalogue (docs/game-bots.md §6.11). The
 * game's author may rename, remove or merge an item by hand, and the bot says nothing of it; but the
 * menu of `/generaricetta` lists the game's items, so one turned through whole shows what exists. Pure.
 *
 * - **An absence decides nothing.** It raises a question (`missing`), or adds a note to one
 *   (`ItemPair.look`): the owner decides, and nothing is linked, merged or marked but by their answer.
 * - **A complete look** is one message whose every page was seen with one filter, one count of pages
 *   and nothing selected (`withPage`). It speaks only of the rarities it lists (`coverageOf`), and never
 *   of a special one (src/rarity.ts): the menu lists players' items of `X`, and none of the game's own.
 * - **In doubt, an item is not missing:** a label cut short that could be its own (`couldBe`), the bot
 *   naming it since, or not known to be of those the menu lists.
 * - **What the latest look at each rarity listed is kept** (`coverage`), so that any name can be asked
 *   about since, by the same rules (`presenceOf`).
 * - **The bot's own word on an item, or a new item of its name, ends what was said of it** (`foundAs`).
 *
 * Names are compared as written, never normalised. Players write them, `__proto__` included: kept in
 * maps by own keys.
 */
import { z } from 'zod';
import { filteredBy } from '#src/ingredients.ts';
import {
  type ItemPair,
  type ItemPairView,
  itemPairViewSchema,
  lookSchema,
  type Presence,
} from '#src/item-names.ts';
import { isSpecialRarity } from '#src/rarity.ts';

/** A complete look: when and where. */
export type Look = z.infer<typeof lookSchema>;

export const MISSING_STATUSES = ['open', 'removed', 'exists'] as const;
export type MissingStatus = (typeof MISSING_STATUSES)[number];
const status = z
  .enum(MISSING_STATUSES)
  .describe(
    'open: not told; removed: no longer in the game, by the owner; exists: still in the game, by the owner, until a later look misses it again'
  );

const missingSchema = z.object({
  item: z.string().describe('The item, by its current name'),
  rarity: z.string().describe('Its rarity when last found missing'),
  status,
  at: z.string().describe('When it was given that status'),
  raised: z.string().describe('When the question was raised, or raised again after exists'),
  first: lookSchema.describe('The first complete look that missed it'),
  last: lookSchema.describe('The latest that did'),
});
export type Missing = z.infer<typeof missingSchema>;

const pageSchema = z.object({
  items: z.array(z.object({ item: z.string(), rarity: z.string() })),
  cut: z.array(z.string()),
});
type Page = z.infer<typeof pageSchema>;

const unknownSchema = z.object({
  label: z.string().describe('The start of the name, as far as its button shows it'),
  rarity: z.string().describe("The filter's rarity; empty without one"),
  look: lookSchema.describe('The latest complete look that listed it'),
});
export type UnknownLabel = z.infer<typeof unknownSchema>;

export const looksSchema = z.object({
  open: z
    .array(
      z.object({
        chat: z.string(),
        message: z.string(),
        sent: z.string(),
        filter: z.string(),
        of: z.number(),
        pages: z.record(z.string(), pageSchema),
      })
    )
    .describe('The looks not complete yet, each with the pages seen, the latest last'),
  latest: lookSchema.nullable().describe('The look completed last'),
  coverage: z
    .record(
      z.string(),
      z.object({
        look: lookSchema,
        listed: z.number(),
        names: z
          .array(z.string())
          .optional()
          .describe(
            'The items of it listed whole; absent from a state kept by game-bots 0.87.6 or earlier, until a start reads them in the log, or another look is seen'
          ),
        cut: z
          .array(z.string())
          .optional()
          .describe('The labels the look cut short; absent as `names`'),
      })
    )
    .describe('The latest complete look at each rarity, and what it listed of it'),
  missing: z
    .record(z.string(), missingSchema)
    .describe('The items a complete look did not list, by name, and what the owner said of each'),
  unknown: z.array(unknownSchema).describe('The names cut short that no catalogued item explains'),
});
export type Looks = z.infer<typeof looksSchema>;

export const initialLooks = (): Looks => ({
  open: [],
  latest: null,
  coverage: {},
  missing: {},
  unknown: [],
});

/** The looks followed at once, and the names cut short remembered: the oldest dropped first. */
const OPEN_LOOKS = 8;
const KEPT_UNKNOWN = 100;
/** The candidates for a rename given of an item, the most alike. */
export const CANDIDATES = 10;

const own = <V>(record: Readonly<Record<string, V>>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;
/** `record` with `key` as `value`: an own one, whatever it is. */
const withKey = <V>(record: Record<string, V>, key: string, value: V): Record<string, V> => {
  const next = { ...record };
  Object.defineProperty(next, key, { value, enumerable: true, writable: true, configurable: true });
  return next;
};
const withoutKey = <V>(record: Record<string, V>, key: string): Record<string, V> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
const ms = (at: string): number => Date.parse(at);

/** A page of the menu, nothing selected, as its message's event tells it. */
export interface SeenPage extends Page {
  chat: string;
  message: string;
  /** When the menu was first sent, and this page seen (ISO). */
  sent: string;
  at: string;
  filter: string;
  number: number;
  of: number;
}

/** A look completed: every item and cut label it listed. */
export interface Listed {
  look: Look;
  items: ReadonlyMap<string, string>;
  cut: ReadonlySet<string>;
}

/**
 * `looks` with the page `p`, and the look it completes, if it does. A page that differs from what it
 * was, or another count of pages, starts its look again: the items moved from page to page meanwhile.
 */
export function withPage(looks: Looks, p: SeenPage): { looks: Looks; done?: Listed } {
  const { chat, message, filter, of, sent } = p;
  const was = looks.open.find(
    (l) => l.chat === chat && l.message === message && l.filter === filter
  );
  const others = looks.open.filter((l) => l !== was);
  const page: Page = { items: p.items, cut: p.cut };
  const key = String(p.number);
  const seen = was?.of === of ? was.pages : {};
  const before = own(seen, key);
  if (before !== undefined && JSON.stringify(before) === JSON.stringify(page)) return { looks };
  const pages = { ...(before === undefined ? seen : {}), [key]: page };
  if (Object.keys(pages).length < of) {
    const open = [...others, { chat, message, sent, filter, of, pages }].slice(-OPEN_LOOKS);
    return { looks: { ...looks, open } };
  }
  const look: Look = { sent, at: p.at, chat, message, rarity: filteredBy(filter) ?? null };
  const items = new Map<string, string>();
  for (const { item, rarity } of Object.values(pages).flatMap((x) => x.items))
    if (!items.get(item)) items.set(item, rarity);
  const cut = new Set(Object.values(pages).flatMap((x) => x.cut));
  return { looks: { ...looks, open: others, latest: look }, done: { look, items, cut } };
}

/**
 * Whether the label cut at `cut` could be the item `name`'s: its name, then ` [<rarity>]` and its
 * tags, starts so, as far as its name tells.
 */
export const couldBe = (cut: string, name: string): boolean =>
  `${name} [`.startsWith(cut) || cut.startsWith(`${name} [`);

/** An item of the catalogue, as a look asks about it. */
export interface Asked {
  /** Its current name, then any it had. */
  names: readonly [string, ...string[]];
  rarity: string;
  /** Whether the menu lists its kind: it lists no equipment; not known of an item never seen. */
  kind: 'listed' | 'equipment' | 'unknown';
  /** When the bot last named it, or it was made (ms). */
  named: number;
}

/**
 * The items of each rarity the look `done` listed whole, for those it speaks of: its filter's, if it
 * lists any; without a filter, each rarity an item listed whole has (`rarityOf`, where not told). Never
 * a special one.
 */
export function coverageOf(
  done: Listed,
  rarityOf: (name: string) => string
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const only = done.look.rarity;
  for (const [name, told] of done.items) {
    const rarity = told === '' ? rarityOf(name) : told;
    if (!isSpecialRarity(rarity) && (only === null || rarity === only))
      out.set(rarity, [...(out.get(rarity) ?? []), name]);
  }
  if (!isSpecialRarity(only) && only !== null && done.cut.size > 0 && !out.has(only))
    out.set(only, []);
  return out;
}

/**
 * Whether the latest complete look at its rarity lists the name `asked.names` gives, by the rules a
 * look finds an item missing by (`withLook`): in doubt, not known.
 */
export function presenceOf(looks: Looks | undefined, asked: Asked): Presence {
  const name = asked.names[0];
  if (isSpecialRarity(asked.rarity)) return { is: 'unknown', at: null, why: 'special' };
  const covered = own(looks?.coverage ?? {}, asked.rarity);
  if (covered?.names === undefined) return { is: 'unknown', at: null, why: 'uncovered' };
  const { at, sent } = covered.look;
  if (covered.names.includes(name)) return { is: 'listed', at };
  if (asked.kind === 'equipment') return { is: 'unknown', at, why: 'equipment' };
  if (asked.kind === 'unknown') return { is: 'unknown', at, why: 'forwarded' };
  if (asked.named >= ms(sent))
    return { is: 'unknown', at: new Date(asked.named).toISOString(), why: 'named' };
  if (covered.cut?.some((c) => couldBe(c, name)) === true) return { is: 'unknown', at, why: 'cut' };
  return { is: 'missing', at, since: own(looks?.missing ?? {}, name)?.first.at ?? at };
}

/**
 * Whether `m` is a question no look can raise, its rarity special: one a state kept by game-bots 0.87.4
 * may hold, left out of every read. What the owner answered stays.
 */
export const isUnasked = (m: Missing): boolean =>
  m.status === 'open' && m.at === m.raised && isSpecialRarity(m.rarity);

/** Whether the two are one look. */
export const sameLook = (a: Look, b: Look): boolean =>
  a.chat === b.chat &&
  a.message === b.message &&
  a.rarity === b.rarity &&
  a.sent === b.sent &&
  a.at === b.at;

/** Whether the menu of `look` was sent after that of `than`. */
const isLater = (look: Look, than: Look | undefined): boolean =>
  than === undefined || ms(look.sent) > ms(than.sent);

/**
 * `looks` and the pairs of names after the complete look `done`, at `at`, over the catalogue's
 * `items` and every name it has (`names`, old ones too).
 */
export function withLook(
  looks: Looks,
  pairs: readonly ItemPair[],
  done: Listed,
  at: string,
  catalogue: {
    items: Iterable<Asked>;
    names: readonly string[];
    rarityOf: (name: string) => string;
    asked: (name: string) => Asked;
  }
): { looks: Looks; pairs: ItemPair[] } {
  const { look, items: listed, cut } = done;
  const cuts = [...cut];
  const covered = coverageOf(done, catalogue.rarityOf);
  const sent = ms(look.sent);
  let { missing, coverage } = looks;
  for (const [rarity, its] of covered)
    if (!isLater(own(coverage, rarity)?.look ?? look, look))
      coverage = withKey(coverage, rarity, {
        look,
        listed: its.length + (rarity === look.rarity ? cut.size : 0),
        names: its,
        cut: cuts,
      });
  const isCut = (names: readonly string[]): boolean =>
    cuts.some((c) => names.some((n) => couldBe(c, n)));
  for (const { names, rarity, kind, named } of catalogue.items) {
    if (kind !== 'listed' || !covered.has(rarity) || named >= sent) continue;
    if (names.some((n) => listed.has(n))) continue;
    const item = names[0];
    const was = own(missing, item);
    if (isCut(names)) {
      if (was?.status === 'open' && isLater(look, was.last)) missing = withoutKey(missing, item);
      continue;
    }
    const first = was?.first ?? look;
    const last = isLater(look, was?.last) ? look : (was?.last ?? look);
    // What the owner said stands; that it exists, until a look begun since misses it again.
    const again = was?.status === 'exists' && sent > ms(was.at);
    const next: Missing =
      was === undefined || again
        ? { item, rarity, status: 'open', at, raised: at, first, last }
        : { ...was, rarity, last };
    missing = withKey(missing, item, next);
  }
  const unknown = [
    ...looks.unknown.filter(
      (u) => !cut.has(u.label) && (u.look.rarity !== look.rarity || isLater(u.look, look))
    ),
    ...cuts.map((label) => ({ label, rarity: look.rarity ?? '', look })),
  ]
    .filter((u) => !isExplained(u, catalogue.names))
    .slice(-KEPT_UNKNOWN);
  const noted = pairs.map((p) => {
    if (p.status !== 'open' || p.joined !== null || !covered.has(p.rarity)) return p;
    if (!listed.has(p.new) || listed.has(p.old) || isCut([p.old])) return p;
    const old = catalogue.asked(p.old);
    if (old.kind === 'equipment' || old.named >= sent || !isLater(look, p.look)) return p;
    return { ...p, look };
  });
  return { looks: { ...looks, missing, coverage, unknown }, pairs: noted };
}

/** Whether a catalogued name explains the label `u`. */
export const isExplained = (u: UnknownLabel, names: readonly string[]): boolean =>
  names.some((n) => couldBe(u.label, n));

/** What the game said of names, since: each item stated, its rarity if told, and each made. */
export interface Said {
  stated: { items: ReadonlyMap<string, string>; sent: number } | undefined;
  made: readonly { item: string; at: string }[];
}

/** How an item missing was found again. */
export const FOUND = ['named', 'taken', 'label'] as const;
export type Found = (typeof FOUND)[number];

/**
 * How what the game `said` finds `m`, called by any of `names`; none if it does not.
 *
 * - `named`: the bot states it, in a message sent after the latest look that missed it; for one the
 *   owner said removed, after they did.
 * - `taken`: its name is another item's now: one made since that look, or stated of another rarity.
 */
export function foundAs(m: Missing, names: readonly string[], said: Said): Found | undefined {
  const since = ms(m.last.sent);
  if (said.made.some((x) => names.includes(x.item) && ms(x.at) > since)) return 'taken';
  const { stated } = said;
  if (stated === undefined || stated.sent <= since) return undefined;
  if (m.status === 'removed' && stated.sent <= ms(m.at)) return undefined;
  const told = names.flatMap((n) => stated.items.get(n) ?? []);
  if (told.length === 0) return undefined;
  return told.some((rarity) => rarity === '' || rarity === m.rarity) ? 'named' : 'taken';
}

/** `looks` without each item missing what the game `said` finds again. */
export function withoutFound(
  looks: Looks,
  said: Said,
  namesOf: (item: string) => readonly string[]
): Looks {
  const all = Object.entries(looks.missing);
  const left = all.filter(([item, m]) => foundAs(m, namesOf(item), said) === undefined);
  return left.length === all.length ? looks : { ...looks, missing: Object.fromEntries(left) };
}

/** An answer of the owner's on an item missing. */
export const missingAnswerSchema = z.object({
  item: z.string().min(1).describe('The item, by its current name, exactly as catalogued'),
  answer: z
    .enum(MISSING_STATUSES)
    .describe(
      'removed: no longer in the game; exists: still in it, not asked about until a later look misses it again; open: not told'
    ),
});
export type MissingAnswered = z.infer<typeof missingAnswerSchema>;

/** That answer as a dated fact: with what was missing, so that it stands on its own in a rebuild. */
export const missingFactSchema = missingAnswerSchema.extend(
  missingSchema.pick({ rarity: true, first: true, last: true }).shape
);

export type MissingFact = z.infer<typeof missingFactSchema>;

/** Several answers given at once. */
export const missingAnswersSchema = z.object({
  answers: z.array(missingAnswerSchema).min(1).max(1000).describe('The answers, each on one item'),
});

/** `looks` with the owner's answer `f`, at `at`. */
export function withMissingAnswer(looks: Looks, f: MissingFact, at: string): Looks {
  const { item, answer, rarity, first, last } = f;
  const was = own(looks.missing, item) ?? { item, rarity, raised: last.at, first, last };
  return { ...looks, missing: withKey(looks.missing, item, { ...was, status: answer, at }) };
}

/** The pairs of characters of a name, in lower case. */
const gramsOf = (name: string): string[] => {
  const all = [...name.toLowerCase()];
  return all.length < 2 ? all : all.slice(1).map((c, i) => `${all[i] as string}${c}`);
};
/**
 * How alike two names are, 0 to 1: the share of their pairs of characters they have in common. It
 * orders the candidates for a rename, and serves nothing else.
 */
export function likeness(a: string, b: string): number {
  const [x, y] = [gramsOf(a), gramsOf(b)];
  const left = new Map<string, number>();
  for (const g of x) left.set(g, (left.get(g) ?? 0) + 1);
  let both = 0;
  for (const g of y) {
    const n = left.get(g) ?? 0;
    if (n === 0) continue;
    both += 1;
    left.set(g, n - 1);
  }
  const all = x.length + y.length;
  return all === 0 ? 0 : Math.round((200 * both) / all) / 100;
}

const candidateSchema = z.object({
  item: z.string().describe('Its name'),
  first: z.string().describe('When it was first seen'),
  likeness: z.number().describe('How alike the two names are, 0 to 1: for their order alone'),
  made: z
    .boolean()
    .describe('A creation of its own is known, which a renamed item’s new name has not'),
});
export type Candidate = z.infer<typeof candidateSchema>;

/** An item missing as its reader sees it. */
export const missingItemSchema = missingSchema.extend({
  seen: z
    .object({
      first: z.string().describe('When it was first seen (a forwarded creation: when made)'),
      last: z.string().nullable().describe("When a message of the bot's last named it"),
    })
    .describe('When the item was seen'),
  candidates: z
    .array(candidateSchema)
    .describe(
      `What it may be called now, for answerItemNames: the items of its rarity first seen after it was last named, equipment left out, the most alike first, ${CANDIDATES} at most`
    ),
});
export type MissingItem = z.infer<typeof missingItemSchema>;

/** The latest complete looks, as their reader sees them. */
export const menuLooksSchema = z.object({
  coverage: z
    .array(
      z.object({
        rarity: z.string(),
        look: lookSchema,
        listed: z
          .number()
          .describe('The items of it listed: under its own filter, those cut short too'),
      })
    )
    .describe('Each rarity a complete look spoke of, with the latest that did, the latest first'),
  unknown: z
    .array(unknownSchema)
    .describe(
      'The names cut short that no catalogued item explains: select each in the menu to have it read whole'
    ),
});
export type MenuLooks = z.infer<typeof menuLooksSchema>;

/** What a complete look found that is new. */
export const lookFoundSchema = z.object({
  look: lookSchema,
  items: z.array(missingItemSchema).describe('The items missing'),
  unknown: z.array(unknownSchema).describe('The names cut short that no catalogued item explains'),
  pairs: z
    .array(itemPairViewSchema)
    .describe('The pairs of item names still open whose newer name it listed, and not the older'),
});
export interface LookFound {
  look: Look;
  items: MissingItem[];
  unknown: UnknownLabel[];
  pairs: ItemPairView[];
}

/** How many names of each kind a notice gives, and how much of each: the reads give all of it. */
const LISTED = 5;
const SHOWN = 50;

/** What the owner is told of a complete look: what it found new, in one short notice. */
export function lookText({ look, items, unknown, pairs }: LookFound): string {
  const named = (name: string): string => {
    const all = [...name];
    return `“${all.length > SHOWN ? `${all.slice(0, SHOWN).join('')}…` : name}”`;
  };
  /** How many of each rarity, in parentheses, then the first few, and how many more. */
  const some = <T extends { rarity: string }>(
    all: readonly T[],
    name: (x: T) => string
  ): string => {
    const counts = new Map<string, number>();
    for (const { rarity } of all) counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
    const by = [...counts]
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([rarity, n]) => `${rarity === '' ? 'rarity not told' : rarity}: ${n}`);
    const more = all.length > LISTED ? `, and ${all.length - LISTED} more` : '';
    return `(${by.join(', ')}): ${all.slice(0, LISTED).map(name).join(', ')}${more}.`;
  };
  // One that is the older name of a pair told of below is told of there.
  const alone = items.filter((m) => !pairs.some((p) => p.old === m.item));
  const filter = look.rarity === null ? '' : ` for [${look.rarity}]`;
  return [
    `The ingredient menu was seen whole${filter} (${look.at}).`,
    ...(alone.length === 0
      ? []
      : [
          `Not in it, ${alone.length} ${some(alone, (m) => named(m.item))}`,
          'Was each removed, renamed, or is it there all the same? (answerMissingItem; answerItemNames, if renamed)',
        ]),
    ...(pairs.length === 0
      ? []
      : [
          `Names that look alike, only the newer in it, ${pairs.length} ${some(pairs, (p) => `${named(p.old)} and ${named(p.new)}`)}`,
          'Is each one item, or two? (answerItemNames)',
        ]),
    ...(unknown.length === 0
      ? []
      : [
          `Names cut short that no known item explains, ${unknown.length} ${some(unknown, (u) => `“${u.label}…”`)}`,
          'Select each in the menu, to have it read whole.',
        ]),
  ].join('\n');
}
