/**
 * Item names that may be one item's (docs/game-bots.md §6.10). An admin of the game may rename an
 * item by hand, and the game has distinct items whose names differ only by a capital, by their
 * spacing or by an `@`: nothing in a name tells which of the two it is. Pure.
 *
 * - **No name is normalised, and no two are linked, but by the owner's answer for that one pair.**
 *   Joining two distinct items is far worse than leaving one split. `looseName` serves one thing
 *   only: raising the question (`withRaised`).
 * - **A pair** is two catalogued names that look alike, of the same rarity, known: the `old` one
 *   first seen before the `new`. It is `open` until answered; `different`, by the owner or by the
 *   evidence of the game's own words; `same`, by the owner alone.
 * - **Evidence only ever tells two items apart** (`withMade`, `withStated`), and settles an open pair
 *   alone; on one the owner answered it is kept for them to see. That there is none proves nothing.
 *   Where a rule is in doubt, it proves nothing.
 * - **What the data says is a suggestion** (`saysOf`): read from what the ingredient menu lists of the
 *   two and when each was named, with its reasons, beside a pair still open. It settles nothing.
 * - **A link joins nothing kept:** what was seen stays under the name it was seen with, and is read
 *   under the current one (src/linked.ts), so that undoing it separates the two exactly. The one
 *   exception is an old name given to a new item, which its records must leave (`withJoined`).
 *
 * Items are named by players, anything, `__proto__` included: kept in maps by own keys.
 */
import { z } from 'zod';

const evidenceSchema = z.object({
  rule: z
    .enum(['created', 'together', 'after'])
    .describe(
      'created: the newer name has a creation of its own, which a rename has not; together: one message of the bot names both; after: the bot named the item by the older name after the newer was first seen'
    ),
  event: z
    .string()
    .nullable()
    .describe('The event of the message that told it; none for a creation'),
  chat: z.string().nullable().describe('Where'),
  message: z.string().nullable().describe("The bot's message; none if not known"),
  at: z.string().describe('When that message was sent'),
});
/** What the game said that tells the two names of a pair apart. */
export type NameEvidence = z.infer<typeof evidenceSchema>;

export const lookSchema = z.object({
  sent: z.string().describe('When the menu was first sent: what it says is as of then'),
  at: z.string().describe('When the last of its pages was seen'),
  chat: z.string().describe('Where'),
  message: z.string().describe("The menu's message"),
  rarity: z.string().nullable().describe('The one rarity its filter names; none without a filter'),
});

const madeSchema = z.object({
  at: z.string().describe('When it was made'),
  chat: z.string().nullable(),
  message: z.string().nullable().describe("The creation's message; none if not known"),
});
/** A creation of an item, as far as its name's history goes. */
export type Made = z.infer<typeof madeSchema>;
/** A creation, and whether another may have been made under its name before, still so called. */
export type Making = Made & {
  /** Equipment, which may be assembled again, or one whose kind is not known: the name may be taken. */
  again: boolean;
};
/** How far apart two tellings of one time may be: an export's is to the minute. */
const TOLD_WITHIN_MS = 2 * 60_000;

export const NAME_ANSWERS = ['same', 'different', 'open'] as const;
export type NameAnswer = (typeof NAME_ANSWERS)[number];

export const itemPairSchema = z.object({
  old: z.string().describe('The name first seen earlier'),
  new: z.string().describe('The other: the current name, if the two are one item'),
  rarity: z.string().describe('The rarity both have'),
  since: z
    .object({ old: z.string(), new: z.string() })
    .describe('When each name was first seen (a forwarded creation: when made)'),
  raised: z.string().describe('When the two were first found alike'),
  status: z
    .enum(NAME_ANSWERS)
    .describe('open: not told; different: two items; same: one item, renamed'),
  by: z
    .enum(['owner', 'evidence'])
    .nullable()
    .describe('Who gave it that status; none while never answered'),
  at: z.string().describe('When it was given that status'),
  evidence: evidenceSchema
    .nullable()
    .describe(
      'What the game said that tells the two apart, whatever the status; none if nothing did'
    ),
  recreated: madeSchema
    .nullable()
    .describe(
      'A creation under the older name once the first item was called so no more (after the newer name was first seen, or after the older was, since the game refuses a name taken): from then on the older name may be a new item’s, so it proves nothing more, and the two can no longer be made one'
    ),
  joined: z
    .string()
    .nullable()
    .describe(
      'When what the older name had was given to the newer for good, a new item having taken the older name: the answer can no longer change, and the older name is the new item’s'
    ),
  look: lookSchema
    .optional()
    .describe(
      'The latest complete look at the ingredient menu (src/looks.ts) that listed the newer name and not the older: for the owner to see, it changes no status; absent if none did'
    ),
});
export type ItemPair = z.infer<typeof itemPairSchema>;

export const itemNamesSchema = z.object({
  pairs: z.array(itemPairSchema).describe('The names that look alike, as raised'),
  made: z
    .record(z.string(), z.array(z.string()))
    .describe(
      'When an item catalogued already was made, by its name, as a creation forwarded to another bot told'
    ),
});
export type ItemNames = z.infer<typeof itemNamesSchema>;

/** A name an item had, and the one it has now: what `currentItemName` reads. */
export const itemLinkSchema = z.object({
  old: z.string().describe('The name the item had'),
  new: z.string().describe('The name it was given (it may have been renamed again: another link)'),
  since: z
    .string()
    .describe('When the new name was first seen: an item made under the old one after is another'),
  joined: z
    .boolean()
    .describe('The old name is a new item’s now: this link is for what is dated before `since`'),
});
export type ItemLink = z.infer<typeof itemLinkSchema>;

export const initialItemNames = (): ItemNames => ({ pairs: [], made: {} });

const own = <V>(record: Readonly<Record<string, V>>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

function withKey<V>(record: Record<string, V>, key: string, value: V): Record<string, V> {
  const next = { ...record };
  Object.defineProperty(next, key, { value, enumerable: true, writable: true, configurable: true });
  return next;
}

/**
 * A name as `withRaised` compares it: NFC, an `@` before a word's character dropped, in lower case,
 * all its white space left out (a rename may take out a line break, or make it a space). For nothing
 * else.
 */
export const looseName = (name: string): string =>
  name
    .normalize('NFC')
    .replace(/@(?=[\p{L}\p{N}_])/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, '');

type Catalogue = Readonly<Record<string, { rarity: string; first: string }>>;

/** The names of each catalogue that look alike, by how (`looseName`): once per catalogue. */
const alike = new WeakMap<Catalogue, Map<string, string[]>>();
function alikeIn(catalogue: Catalogue): Map<string, string[]> {
  let by = alike.get(catalogue);
  if (by === undefined) {
    by = new Map();
    for (const name of Object.keys(catalogue)) {
      const loose = looseName(name);
      const names = by.get(loose);
      if (names === undefined) by.set(loose, [name]);
      else names.push(name);
    }
    alike.set(catalogue, by);
  }
  return by;
}

/** Whether `p` is of the names `a` and `b`, in either order, and not one joined for good. */
const isOf = (p: ItemPair, a: string, b: string): boolean =>
  p.joined === null && ((p.old === a && p.new === b) || (p.old === b && p.new === a));

/** The pair of the two names, in either order, if one is kept that is not joined for good. */
export const pairOf = (names: ItemNames, a: string, b: string): ItemPair | undefined =>
  names.pairs.find((p) => isOf(p, a, b));

/** The names of every pair that may still be answered: what is kept of them apart is for these. */
const paired = new WeakMap<ItemNames['pairs'], Set<string>>();
export function isPaired(names: ItemNames, item: string): boolean {
  let all = paired.get(names.pairs);
  if (all === undefined) {
    all = new Set(names.pairs.flatMap((p) => (p.joined === null ? [p.old, p.new] : [])));
    paired.set(names.pairs, all);
  }
  return all.has(item);
}

/**
 * `names` with a pair raised, open, at `at`, for each of `which` and each other name of the
 * catalogue that looks alike, of the same rarity, known: the one first seen earlier is the older (at
 * the same time, the one catalogued before). A name of nothing the comparison keeps looks like none.
 */
export function withRaised(
  names: ItemNames,
  catalogue: Catalogue,
  which: readonly string[],
  at: string
): ItemNames {
  const { pairs } = names;
  const found: ItemPair[] = [];
  for (const name of which) {
    const entry = own(catalogue, name);
    const loose = looseName(name);
    if (entry === undefined || entry.rarity === '' || loose === '') continue;
    const all = alikeIn(catalogue).get(loose) ?? [];
    for (const other of all) {
      const its = own(catalogue, other);
      if (other === name || its?.rarity !== entry.rarity) continue;
      if ([...pairs, ...found].some((p) => isOf(p, name, other))) continue;
      const d = Date.parse(entry.first) - Date.parse(its.first);
      const older = d === 0 ? all.indexOf(name) < all.indexOf(other) : d < 0;
      const since = older
        ? { old: entry.first, new: its.first }
        : { old: its.first, new: entry.first };
      found.push({
        old: older ? name : other,
        new: older ? other : name,
        rarity: entry.rarity,
        since,
        raised: at,
        status: 'open',
        by: null,
        at,
        evidence: null,
        recreated: null,
        joined: null,
      });
    }
  }
  return found.length === 0 ? names : { ...names, pairs: [...pairs, ...found] };
}

/** `p` told apart by `evidence`, at `at`: settled if open; else kept for the owner to see. */
const provenBy = (p: ItemPair, evidence: NameEvidence, at: string): ItemPair =>
  p.status === 'open'
    ? { ...p, evidence, status: 'different', by: 'evidence', at }
    : { ...p, evidence };

const mapPairs = (names: ItemNames, f: (p: ItemPair) => ItemPair): ItemNames => {
  const pairs = names.pairs.map((p) => (p.joined === null ? f(p) : p));
  return pairs.every((p, i) => p === names.pairs[i]) ? names : { ...names, pairs };
};

/**
 * `names` with what the creations known (`madeOf`, those of a name) tell of each pair:
 *
 * - **The newer name has its own:** the two are different, since a rename makes none. Only one made
 *   by the time the name was first seen: the game refuses a name taken, so one made after was made
 *   once the item first seen under it was no longer called so, and says nothing of that item.
 * - **The older name has one made after the newer was first seen,** or after the older was, but for
 *   equipment, which may be assembled again (`recreated`): the older name may be a new item's from
 *   then on, and what was taken from its sightings since as evidence is not.
 */
export function withMade(
  names: ItemNames,
  madeOf: (name: string) => readonly Making[],
  at: string
): ItemNames {
  return mapPairs(names, (p) => {
    const first = Date.parse(p.since.new);
    let next = p;
    const born = madeOf(p.new).find((m) => Date.parse(m.at) <= first);
    if (born !== undefined && p.evidence === null) {
      const { chat, message } = born;
      next = provenBy(next, { rule: 'created', event: null, chat, message, at: born.at }, at);
    }
    const taken = Date.parse(p.since.old) + TOLD_WITHIN_MS;
    const again = madeOf(p.old)
      .filter((m) => Date.parse(m.at) > (m.again ? first : Math.min(first, taken)))
      .map(({ chat, message, at }): Made => ({ at, chat, message }))
      .reduce<Made | null>(
        (a, m) => (a === null || Date.parse(m.at) < Date.parse(a.at) ? m : a),
        p.recreated
      );
    if (again === null || again === p.recreated) return next;
    next = { ...next, recreated: again };
    const { evidence } = next;
    if (evidence === null || evidence.rule === 'created') return next;
    if (Date.parse(evidence.at) < Date.parse(again.at)) return next;
    return next.by === 'evidence'
      ? { ...next, evidence: null, status: 'open', by: null, at }
      : { ...next, evidence: null };
  });
}

/** The items a message of the bot's own states as they are now: each its rarity, empty if not told. */
export interface Stated {
  items: ReadonlyMap<string, string>;
  /** When the message was first sent (ms): an edit of an older one may repeat what it said then. */
  sent: number;
  event: string;
  chat: string | null;
  message: string | null;
}

/**
 * `names` with what a message of the bot's (`s`) proves of each pair: it names both, or the older
 * one, and was sent after the newer was first seen. Nothing if its rarity is told and is another, if
 * it was sent before the newer name was first seen, or once the older name was made anew.
 */
export function withStated(names: ItemNames, s: Stated, at: string): ItemNames {
  const isIn = (name: string, rarity: string): boolean => {
    const told = s.items.get(name);
    return told !== undefined && (told === '' || told === rarity);
  };
  return mapPairs(names, (p) => {
    if (p.evidence !== null || !isIn(p.old, p.rarity)) return p;
    if (p.recreated !== null && s.sent >= Date.parse(p.recreated.at)) return p;
    const first = Date.parse(p.since.new);
    const together = isIn(p.new, p.rarity) && s.sent >= first;
    if (!together && s.sent <= first) return p;
    const { event, chat, message } = s;
    const said = { event, chat, message, at: new Date(s.sent).toISOString() };
    return provenBy(p, { rule: together ? 'together' : 'after', ...said }, at);
  });
}

/** The links of the pairs answered `same`, in the order raised: once per list of pairs. */
const linksKept = new WeakMap<ItemNames['pairs'], ItemLink[]>();
export function itemLinksOf(names: ItemNames): ItemLink[] {
  let links = linksKept.get(names.pairs);
  if (links === undefined) {
    links = names.pairs.flatMap((p) =>
      p.status === 'same'
        ? [{ old: p.old, new: p.new, since: p.since.new, joined: p.joined !== null }]
        : []
    );
    linksKept.set(names.pairs, links);
  }
  return links;
}

/**
 * The name an item has now, by one it had: `name` itself if no link of `links` (`state.itemLinks()`)
 * is of it. With `at` (ISO, or ms), the time of the message that made the item: one made under the
 * old name after the new one was first seen is another item, called so still.
 */
export function currentItemName(
  links: readonly ItemLink[],
  name: string,
  at?: string | number
): string {
  const t = at === undefined ? undefined : typeof at === 'number' ? at : Date.parse(at);
  const before = (l: ItemLink): boolean => t !== undefined && t <= Date.parse(l.since);
  const from = links
    .filter((l) => l.old === name && (before(l) || (t === undefined && !l.joined)))
    .sort((a, b) => Date.parse(a.since) - Date.parse(b.since))[0];
  if (from === undefined) return name;
  let now = from.new;
  // Each link is of one name, and none leads back (`answerRefused`): the way is as long as the links.
  for (let i = 0; i < links.length; i += 1) {
    const next = links.find((l) => !l.joined && l.old === now);
    if (next === undefined) break;
    now = next.new;
  }
  return now;
}

/** An answer of the owner's: whether two names are one item's. */
export const nameAnswerSchema = z.object({
  old: z.string().min(1).describe('The older name, exactly as catalogued'),
  new: z.string().min(1).describe('The newer name, exactly as catalogued'),
  answer: z
    .enum(NAME_ANSWERS)
    .describe('same: one item, renamed; different: two items; open: not told, asked again'),
});
export type NamesAnswered = z.infer<typeof nameAnswerSchema>;

/**
 * Why the pairs kept do not allow the answer `a`; none if they do. Two names are one item only where
 * nothing answered says otherwise: an older name has one newer, no chain leads back to its start,
 * and none joins two names told different.
 */
export function answerRefused(names: ItemNames, a: NamesAnswered): string | undefined {
  if (a.old === a.new) return 'one name, not two';
  const pair = pairOf(names, a.old, a.new);
  if (
    pair?.old !== a.old &&
    names.pairs.some((p) => p.joined !== null && p.old === a.old && p.new === a.new)
  )
    return `“${a.old}” is a new item’s name now: what it had is “${a.new}”’s for good`;
  if (a.answer === 'open') return undefined;
  const links = itemLinksOf(names).filter(
    (l) => !(l.joined || (pair !== undefined && l.old === pair.old && l.new === pair.new))
  );
  const now = (name: string): string => currentItemName(links, name);
  if (a.answer === 'different')
    return now(a.old) === now(a.new)
      ? `both are “${now(a.old)}” by other answers: change those first`
      : undefined;
  if (pair !== undefined && pair.recreated !== null)
    return `a new item was named “${pair.old}” on ${pair.recreated.at}: what each had can no longer be told apart`;
  const other = links.find((l) => l.old === a.old);
  if (other !== undefined) return `“${a.old}” is “${other.new}” already`;
  if (now(a.new) === a.old) return `“${a.new}” is “${a.old}” already, by other answers`;
  const apart = names.pairs.find(
    (p) =>
      p !== pair &&
      p.joined === null &&
      p.status === 'different' &&
      [now(p.old), now(p.new)].sort().join('\n') === [a.old, now(a.new)].sort().join('\n')
  );
  return apart === undefined
    ? undefined
    : `“${apart.old}” and “${apart.new}” are different items: change that answer first`;
}

/**
 * `names` with the owner's answer `a`, at `at`: `names` itself if refused (`answerRefused`), or if it
 * is the owner's answer already. A pair not raised is made one, its names first seen as `first` says;
 * one kept the other way round takes the answer's.
 */
export function withAnswer(
  names: ItemNames,
  a: NamesAnswered,
  at: string,
  known: { rarity: string; first: (name: string) => string }
): ItemNames {
  if (answerRefused(names, a) !== undefined) return names;
  const was = pairOf(names, a.old, a.new);
  const kept = was?.old === a.old ? was : undefined;
  if (kept?.status === a.answer && kept.by === 'owner') return names;
  const pair: ItemPair = {
    ...(kept ?? {
      old: a.old,
      new: a.new,
      rarity: was?.rarity ?? known.rarity,
      since: { old: known.first(a.old), new: known.first(a.new) },
      raised: was?.raised ?? at,
      evidence: null,
      recreated: null,
      joined: null,
    }),
    status: a.answer,
    by: 'owner',
    at,
  };
  return {
    ...names,
    pairs:
      was === undefined ? [...names.pairs, pair] : names.pairs.map((p) => (p === was ? pair : p)),
  };
}

/** The live link of the older name `old`, if one, which an item made under it at `at` breaks. */
export function brokenBy(names: ItemNames, old: string, at: string): ItemPair | undefined {
  return names.pairs.find(
    (p) =>
      p.joined === null &&
      p.status === 'same' &&
      p.old === old &&
      Date.parse(at) > Date.parse(p.since.new)
  );
}

const WEIGHT: Record<NameAnswer, number> = { open: 0, different: 1, same: 2 };
const weightOf = (p: ItemPair): number => WEIGHT[p.status] * 2 + (p.by === 'owner' ? 1 : 0);

/**
 * `names` once an item named as the older name of the linked `pair` was made (`made`), at `at`: what
 * that name had is the newer's for good. The pair stays, joined, to resolve the old name by date
 * (`currentItemName`); every other pair of the item that had it is the newer name's, the one told
 * kept where both had one.
 */
export function withJoined(names: ItemNames, pair: ItemPair, made: Made, at: string): ItemNames {
  const { old: gone, new: name } = pair;
  const pairs: ItemPair[] = [];
  for (const p of names.pairs) {
    if (p === pair) {
      pairs.push({ ...p, recreated: made, joined: at });
      continue;
    }
    // One joined before is of an earlier item of its older name: only what it became is this one.
    const older = p.old === gone && p.joined === null ? name : p.old;
    const newer = p.new === gone ? name : p.new;
    const moved = older === p.old && newer === p.new ? p : { ...p, old: older, new: newer };
    if (older === newer) continue;
    const i = moved.joined === null ? pairs.findIndex((q) => isOf(q, older, newer)) : -1;
    if (i < 0) pairs.push(moved);
    else if (weightOf(moved) > weightOf(pairs[i] as ItemPair)) pairs[i] = moved;
  }
  const times = own(names.made, gone);
  if (times === undefined) return { ...names, pairs };
  const { [gone]: _, ...rest } = names.made;
  return { pairs, made: withKey(rest, name, [...(own(rest, name) ?? []), ...times].sort()) };
}

/** `names` with `item`, catalogued already, told made at `at` (ISO) by a forwarded creation. */
export function withForwardedMade(names: ItemNames, item: string, at: string): ItemNames {
  const was = own(names.made, item) ?? [];
  return was.includes(at)
    ? names
    : { ...names, made: withKey(names.made, item, [...was, at].sort()) };
}

export const presenceSchema = z.object({
  is: z
    .enum(['listed', 'missing', 'unknown'])
    .describe(
      'listed, or missing: in the latest complete look at the ingredient menu that covers its rarity, or not in it where it should be; unknown: no look tells (`why`)'
    ),
  at: z
    .string()
    .nullable()
    .describe(
      'When that look was seen; of one named since, when it was named; none without either'
    ),
  since: z.string().optional().describe('Of one missing, the first look that missed it'),
  why: z
    .enum(['uncovered', 'special', 'equipment', 'forwarded', 'cut', 'named'])
    .optional()
    .describe(
      'Of one unknown. uncovered: no complete look covers its rarity; special, equipment: the menu does not list its kind, or not all of it; forwarded: known by a forwarded creation alone; cut: a label cut short could be its own; named: the bot named it after the look'
    ),
});
/** Whether the ingredient menu lists a name (`presenceOf`, src/looks.ts). */
export type Presence = z.infer<typeof presenceSchema>;

export const saysSchema = z.object({
  what: z
    .enum(['renamed', 'two', 'gone', 'unknown'])
    .describe(
      'renamed: probably one item, renamed; two: two items; gone: neither is in the game any more; unknown: the data does not tell yet'
    ),
  reasons: z
    .array(z.string())
    .describe('Why, in plain words; of `unknown`, what is not known and what would tell'),
});
/** What the data kept says of a pair still open: a suggestion, which settles nothing. */
export type Says = z.infer<typeof saysSchema>;

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const EVIDENCE: Readonly<Record<NameEvidence['rule'], string>> = {
  created: 'the newer name has a creation of its own, which an item renamed has not',
  together: 'one message of the bot names both',
  after: 'the bot named the older after the newer had appeared',
};

/** What a name's presence not known asks for: what would tell, or that nothing does. */
function unknownWords(p: Presence, which: string, rarity: string): string | undefined {
  if (p.is !== 'unknown') return undefined;
  if (p.why === 'special')
    return `the menu does not list every item of [${rarity}]: it cannot tell`;
  if (p.why === 'equipment') return 'the menu lists no equipment: it cannot tell';
  return p.why === 'cut'
    ? `a name the menu cuts short could be the ${which}: select it there, and it is read whole`
    : `a complete menu that lists [${rarity}] would tell: every page of it, nothing selected`;
}

/**
 * What the data says of the pair `p`, open, by whether the menu lists each name (`menu`), when the
 * bot last named each (`last`), whether the newer has a creation of its own (`made`), and whether
 * other answers of the owner's rule out that the two are one (`refused`).
 */
export function saysOf(
  p: ItemPair,
  {
    menu,
    last,
    made,
    refused,
  }: {
    menu: { old: Presence; new: Presence };
    last: { old: string | null };
    made: boolean;
    refused: boolean;
  }
): Says {
  const day = (at: string): string => DAY.format(Date.parse(at));
  const two = (reason: string): Says => ({ what: 'two', reasons: [reason] });
  if (p.evidence !== null) return two(`${EVIDENCE[p.evidence.rule]}, on ${day(p.evidence.at)}`);
  if (p.recreated !== null)
    return two(`a new item was made under the older name on ${day(p.recreated.at)}`);
  const { old, new: newer } = menu;
  if (old.is === 'unknown' || newer.is === 'unknown') {
    const words = [
      unknownWords(old, 'older', p.rarity),
      unknownWords(newer, 'newer', p.rarity),
    ].flatMap((w) => w ?? []);
    return { what: 'unknown', reasons: [...new Set(words)] };
  }
  if (old.is === 'listed')
    return two(
      newer.is === 'listed' ? 'the menu lists both names' : 'the menu still lists the older name'
    );
  if (newer.is === 'missing') return { what: 'gone', reasons: ['the menu lists neither name'] };
  if (made) return two(EVIDENCE.created);
  if (last.old !== null && Date.parse(last.old) >= Date.parse(p.since.new))
    return two(`${EVIDENCE.after}, on ${day(last.old)}`);
  if (refused)
    return { what: 'unknown', reasons: ['your other answers already say what one of them is'] };
  return {
    what: 'renamed',
    reasons: [
      'the menu lists the newer name alone',
      'no creation of the newer name is known, and an item renamed has none',
      ...(last.old === null
        ? []
        : [
            `the bot last named the older on ${day(last.old)}, before the newer first appeared, on ${day(p.since.new)}`,
          ]),
    ],
  };
}

/** A pair as its reader sees it: with when each name was first and last seen. */
export const itemPairViewSchema = itemPairSchema.omit({ since: true }).extend({
  menu: z
    .object({ old: presenceSchema, new: presenceSchema })
    .optional()
    .describe('Whether the ingredient menu lists each name; absent for a pair joined for good'),
  says: saysSchema
    .optional()
    .describe('What the data says of a pair still open: a suggestion, for the owner to answer'),
  settled: z
    .enum(['links', 'missing'])
    .optional()
    .describe(
      'The pair itself is not answered, and its `status` follows from other answers of the owner’s, for as long as they stand. links: both names are one item’s already; missing: they said what became of the older name (answerMissingItem), so the newer is another item'
    ),
  seen: z
    .object({
      old: z.object({ first: z.string(), last: z.string().nullable() }),
      new: z.object({ first: z.string(), last: z.string().nullable() }),
    })
    .describe(
      "When each name was first seen (a forwarded creation: when made), and last named by a message of the bot's own; none if by none since"
    ),
});
export type ItemPairView = z.infer<typeof itemPairViewSchema>;

/** What the owner is told of pairs newly raised: each, in one notice. */
export function raisedText(pairs: readonly ItemPairView[]): string {
  const day = (at: string): string => at.slice(0, 10);
  const last = (at: string | null): string =>
    at === null ? 'never named by the game' : `last ${day(at)}`;
  const lines = pairs.map(
    (p) =>
      `- “${p.old}” (first seen ${day(p.seen.old.first)}, ${last(p.seen.old.last)}) and “${p.new}” (first seen ${day(p.seen.new.first)}) [${p.rarity}]`
  );
  return [
    pairs.length === 1
      ? 'Two item names look alike: one item renamed, or two items?'
      : `${pairs.length} pairs of item names look alike: is each one item renamed, or two items?`,
    ...lines,
    'They count as different items until you answer (answerItemNames: same, or different).',
  ].join('\n');
}
