/**
 * The pictures of the items made usable (#33, docs/game-bots.md §6.8), as `loregame-state` keeps
 * them (`item_pictures`): the game's own pictures of an item, from its two sources. Pure: the
 * section, how it changes, which item a `/usa` names, what an event asks of the state, and its read.
 *
 * - **A use:** a player's `/usa <text>` the bot answered with a picture, in reply to it or, a link
 *   preview's, in a message of its own paired with it (#37; `loregame.usePicture`). The answer
 *   names nothing: the item is the one whose name the typed text matches among the items the
 *   catalogue knows to be usable (`[usabile]`, `usableMatches`). One the text matches none of, or
 *   several, is no one's: no picture kept, the owner told. A text answer whose
 *   link preview shows a picture (#36) is one too, its entry keeping the preview's `url`: a script
 *   may show another picture at the next use.
 * - **Its creation:** a `/generautilizzo` outcome (`loregame.generated` of kind `utility`) whose
 *   content, the player's message the flow took, is a picture.
 * - **What is kept,** as the places' pictures are (src/media.ts, docs/game-bots.md §6.2): a photo,
 *   fetched through the account's `photo` and kept by its hash (`image`); a fetch that failed,
 *   `unknown`, tried again with the bounded retries; a GIF, or a picture sent as a file, which
 *   `photo` does not fetch, or a message it finds no photo in, `other`, a use's told the owner.
 *   Anything else (an audio, a text, a script) is no picture. What an item made usable holds is
 *   kept whole beside its creation, whatever it is (src/contents.ts).
 * - **A use is kept as soon as it is read** (`withUse`, the reducer's, game-bots 0.71.0): its entry
 *   `unknown` until fetched, live or replayed from a rebuild's history alike; each start asks for
 *   every use not fetched (`usesWanted`), the backfill of the past ones.
 * - **Each picture** with who: the player who used it, or made it usable. The latest version of a
 *   use's answer is kept, its edits included: a picture of the same message replaces the one
 *   before.
 *
 * Items are named by players, anything, `__proto__` included.
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { PICTURE_KINDS, type PictureKind, USE_MEDIA } from '#src/generators.ts';
import { type MediaEntry, mediaEntrySchema, type Sight } from '#src/media.ts';
import { isUsername, type PlayerRef, playerRefSchema, refOfKey } from '#src/player-ref.ts';
import { CONTENT_EVENT, GENERATED_EVENT, USE_PICTURE_EVENT } from '#src/plugins/loregame.ts';

/** The tag an item usable carries, as the bot writes it (`[usabile]`). */
export const USABLE_TAG = 'usabile';

export const itemPictureSchema = z.object({
  player: playerRefSchema
    .nullable()
    .describe(
      'Who: the player who used it (a use), or made it usable (its creation); their id, else their username; none if not known'
    ),
  media: mediaEntrySchema.describe(
    "The picture: its id (its bytes in the files, `media({ id })`), and where it was seen (`via`: `use`, a /usa's answer, its latest version; `utility`, its creation's content; `at`, when)"
  ),
  url: z
    .string()
    .nullable()
    .optional()
    .describe(
      "A use's shown through its answer's link preview (#36): the page's URL, as Telegram resolved it (none if not told); absent for a picture of the message's own"
    ),
});
export type ItemPicture = z.infer<typeof itemPictureSchema>;

export const itemPicturesSchema = z.record(
  z.string(),
  z.object({ pictures: z.array(itemPictureSchema).describe('Its pictures, oldest first') })
);
export type ItemPictures = z.infer<typeof itemPicturesSchema>;

const own = (s: ItemPictures, item: string): ItemPictures[string] | undefined =>
  Object.hasOwn(s, item) ? s[item] : undefined;

/** `s` with `item` set to `pictures`, as an own property whatever the name. */
function withItem(s: ItemPictures, item: string, pictures: ItemPicture[]): ItemPictures {
  const next = { ...s };
  Object.defineProperty(next, item, {
    value: { pictures },
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return next;
}

/**
 * The section with `picture` of `item`'s, in time order: one of a message already kept (an edit of
 * a use's answer, or a fetch that succeeded after it failed) replaces it, but a failed fetch's
 * (`unknown`); the same again changes nothing (the section is the same object).
 */
export function withItemPicture(s: ItemPictures, item: string, picture: ItemPicture): ItemPictures {
  const was = own(s, item)?.pictures ?? [];
  const { chat, message } = picture.media.source;
  const same = (p: ItemPicture): boolean =>
    p.media.source.chat === chat && p.media.source.message === message;
  const kept = was.find(same);
  if (kept !== undefined && JSON.stringify(kept) === JSON.stringify(picture)) return s;
  // A fetch of a message kept already that failed tells nothing new.
  if (kept !== undefined && picture.media.kind === 'unknown') return s;
  const rest = was.filter((p) => !same(p));
  const at = rest.findIndex((p) => p.media.source.at > picture.media.source.at);
  const i = at < 0 ? rest.length : at;
  return withItem(s, item, [...rest.slice(0, i), picture, ...rest.slice(i)]);
}

/**
 * The section with each picture's player the person `swap` gives for them: `s` itself if `swap`
 * gives each the reference it was handed.
 */
export function withPicturePlayers(
  s: ItemPictures,
  swap: (r: PlayerRef | null) => PlayerRef | null
): ItemPictures {
  let next = s;
  for (const [item, { pictures }] of Object.entries(s)) {
    const swapped = pictures.map((p) => {
      const player = swap(p.player);
      return player === p.player ? p : { ...p, player };
    });
    if (swapped.every((p, i) => p === pictures[i])) continue;
    next = withItem(next, item, swapped);
  }
  return next;
}

/** The section with every player known by `username` alone (any case) known by `id` instead. */
export const linkedItemPictures = (s: ItemPictures, id: string, username: string): ItemPictures =>
  withPicturePlayers(s, (r) => (isUsername(r, username) ? { id } : r));

/** A name as `usableMatches` compares it: NFC, lower case, its spaces one. */
const folded = (s: string): string => s.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();

/**
 * The items a `/usa`'s typed text names, among those `catalogue` knows to be usable (`[usabile]`),
 * in name order: those whose name is the text, in any case; else, as the game matches (#39), those
 * whose name holds every word of it, in any order (the text may be partial: `pesce` for
 * `un pesce rosso`, `pesce grande` for `un pesce rosso grande`). None for an empty text. The use is
 * one item's when exactly one matches. The names of one item (`now`, its current one) are one match:
 * the current, if it matches.
 */
export function usableMatches(
  typed: string,
  catalogue: Readonly<Record<string, { tags: readonly string[] }>>,
  now: (name: string) => string = (name) => name
): string[] {
  const text = folded(typed);
  if (text === '') return [];
  const usable = Object.keys(catalogue).filter((name) =>
    (catalogue[name]?.tags ?? []).includes(USABLE_TAG)
  );
  const exact = usable.filter((name) => folded(name) === text);
  const words = text.split(' ');
  const found =
    exact.length > 0
      ? exact
      : usable.filter((name) => {
          const n = folded(name);
          return words.every((w) => n.includes(w));
        });
  const items = new Map<string, string>();
  for (const name of found)
    if (!items.has(now(name)) || now(name) === name) items.set(now(name), name);
  return [...items.values()].sort();
}

/** What a picture's media kind is called in a notice. */
const KIND_WORDS: Record<PictureKind, string> = {
  photo: 'a photo the account found no picture in',
  animation: 'a GIF',
  file: 'a picture sent as a file',
};

/**
 * The owner's notice of a `/usa` whose typed text names no one usable item (#33): none, or several
 * (#39), each named.
 */
export const unmatchedText = (typed: string, matches: readonly string[]): string =>
  `A /usa of "${typed}" matched ${
    matches.length === 0
      ? 'no item known to be usable'
      : `several usable items (${matches.join(', ')})`
  }: its picture was not kept.`;

/** The owner's notice of an item's picture the account's `photo` cannot fetch (#33). */
export const unfetchableText = (item: string, via: 'use' | 'utility', media: PictureKind): string =>
  `The picture of ${item} ${via === 'use' ? 'shown by a /usa' : 'given at its creation'} is ${KIND_WORDS[media]}, which cannot be fetched: not kept.`;

const useSchema = z.looseObject({
  chat: z.string(),
  player: z.unknown(),
  owner: z.boolean(),
  typed: z.string(),
  answer: z.string(),
  media: z.enum(USE_MEDIA),
  url: z.string().nullable().optional(),
  pending: z.literal(true).optional(),
});
type Use = z.infer<typeof useSchema>;
/** A use's preview URL as its entry keeps it (#36): none for a picture of the answer's own. */
const urlOf = (u: Use): { url?: string | null } =>
  u.media === 'preview' ? { url: u.url ?? null } : {};
/**
 * The section after a use (\`loregame.usePicture\`, its \`player\` the key the state keeps them by,
 * \`keyed\`): the one usable item its text names, with its answer's picture not fetched yet
 * (\`unknown\`; the state fetches it, live or at a start) or, a GIF or a picture sent as a file,
 * \`other\`. A use naming no one item changes nothing (the live state tells it); an answer kept
 * already, fetched, is not undone (\`withItemPicture\`). Read live, replayed, or from a rebuild's
 * history alike: a rebuild so gives the past uses, whose pictures a start asks for.
 */
export function withUse(
  s: ItemPictures,
  e: BusEvent,
  catalogue: Readonly<Record<string, { tags: readonly string[] }>>,
  now?: (name: string) => string
): ItemPictures {
  if (e.type !== USE_PICTURE_EVENT) return s;
  const u = useSchema.safeParse(e);
  if (!u.success) return s;
  const matches = usableMatches(u.data.typed, catalogue, now);
  if (matches.length !== 1) return s;
  const key = u.data.player;
  const player = typeof key === 'string' && key !== '' ? refOfKey(key) : null;
  const source = {
    chat: u.data.chat,
    message: u.data.answer,
    via: 'use' as const,
    at: new Date(e.t).toISOString(),
  };
  const kind = u.data.media === 'photo' || u.data.media === 'preview' ? 'unknown' : 'other';
  return withItemPicture(s, matches[0] as string, {
    player,
    media: { id: null, kind, source },
    ...urlOf(u.data),
  });
}

/** The uses whose picture is not fetched yet (\`unknown\`), each item's: what a start asks for. */
export function usesWanted(s: ItemPictures): { item: string; picture: ItemPicture }[] {
  return Object.entries(s).flatMap(([item, { pictures }]) =>
    pictures
      .filter((p) => p.media.kind === 'unknown' && p.media.source.via === 'use')
      .map((picture) => ({ item, picture }))
  );
}

const utilitySchema = z.looseObject({
  chat: z.string(),
  player: z.unknown(),
  owner: z.boolean(),
  kind: z.literal('utility'),
  name: z.string(),
  content: z.object({
    chat: z.string(),
    message: z.string(),
    media: z.enum(PICTURE_KINDS),
  }),
});

/**
 * What a parser event asks of the state for an item's picture: a photo to fetch (`sight` alone);
 * a GIF or a picture sent as a file, which `photo` does not fetch (`other`), a use's told too
 * (`notice`); a use naming no one usable item, told (`notice` alone).
 */
export interface ItemAsk {
  sight?: Sight;
  notice?: string;
  /** No photo: kept as `other`. */
  other?: true;
  /** A link preview Telegram had not built yet (#36): its picture asked for later, not now. */
  later?: true;
}

/**
 * What the parser event `e` asks for an item's picture (#33), `catalogue` giving the catalogue as
 * the state holds it then (asked for a use alone): a use's answer, or a creation's content, that is
 * a photo, to fetch; one that is a GIF or a picture sent as a file, kept as such, a use's told (a
 * creation's is kept whole with what the item holds, src/contents.ts); a use naming no one usable
 * item, told; none else. `now` as in `usableMatches`.
 */
export function itemAskOf(
  e: BusEvent,
  catalogue: () => Readonly<Record<string, { tags: readonly string[] }>>,
  now?: (name: string) => string
): ItemAsk | undefined {
  const at = new Date(e.t).toISOString();
  let item: string;
  let via: 'use' | 'utility';
  let chat: string;
  let message: string;
  let media: PictureKind;
  let by: { player: unknown; owner: boolean };
  if (e.type === USE_PICTURE_EVENT) {
    const u = useSchema.safeParse(e);
    if (!u.success) return undefined;
    const matches = usableMatches(u.data.typed, catalogue(), now);
    if (matches.length !== 1) return { notice: unmatchedText(u.data.typed, matches) };
    item = matches[0] as string;
    via = 'use';
    chat = u.data.chat;
    message = u.data.answer;
    by = { player: u.data.player, owner: u.data.owner };
    // A link preview's picture (#36), fetched as a photo's; one not built yet, later.
    if (u.data.media === 'preview') {
      const sight: Sight = { entity: 'item', key: item, name: item, chat, message, via, at, by };
      return {
        sight: { ...sight, ...urlOf(u.data) },
        ...(u.data.pending === true ? { later: true as const } : {}),
      };
    }
    media = u.data.media;
  } else if (e.type === GENERATED_EVENT || e.type === CONTENT_EVENT) {
    const g = utilitySchema.safeParse(e);
    if (!g.success) return undefined;
    item = g.data.name;
    via = 'utility';
    ({ chat, message, media } = g.data.content);
    by = { player: g.data.player, owner: g.data.owner };
  } else return undefined;
  const sight: Sight = { entity: 'item', key: item, name: item, chat, message, via, at, by };
  if (media === 'photo') return { sight };
  return {
    sight,
    other: true,
    ...(via === 'use' ? { notice: unfetchableText(item, via, media) } : {}),
  };
}

/** A picture of an item, as its read gives it: who, when, and the picture. */
export interface ItemPictureView {
  /** The player who used it, or made it usable; none if not known. */
  player: PlayerRef | null;
  /** When: the answer's (its latest version's), or the creation's. */
  at: string;
  /** Its id is for `media({ id })`. */
  picture: MediaEntry;
  /**
   * A use's shown through its answer's link preview (#36): the page's URL, as Telegram resolved it;
   * none for a picture of the message's own, or a preview whose URL was not told. Uses of the same
   * item with different URLs showed different pictures (a script may change it between uses).
   */
  url: string | null;
}

/** An item's pictures, as `state.itemPictures` reads them. */
export interface ItemPicturesView {
  item: string;
  /** The latest use's picture kept (an `image`), if any. */
  use: ItemPictureView | null;
  /** Its creation's picture kept (an `image`), the latest, if any. */
  creation: ItemPictureView | null;
  /**
   * Every entry kept, oldest first, each with its source (`picture.source.via`) and kind: an
   * `image`; `other`, a GIF or a picture sent as a file, not fetchable; `unknown`, not fetched.
   */
  pictures: ItemPictureView[];
}

const viewOf = (p: ItemPicture): ItemPictureView => ({
  player: p.player,
  at: p.media.source.at,
  picture: p.media,
  url: p.url ?? null,
});

/** Every item with a picture kept (#33), in name order; one, by its exact name. */
export function itemPicturesOf(
  s: ItemPictures,
  filter: { item?: string | undefined } = {}
): ItemPicturesView[] {
  const out: ItemPicturesView[] = [];
  for (const item of Object.keys(s).sort()) {
    if (filter.item !== undefined && item !== filter.item) continue;
    const pictures = (own(s, item)?.pictures ?? []).map(viewOf);
    const latest = (via: string): ItemPictureView | null =>
      pictures.findLast((p) => p.picture.source.via === via && p.picture.kind === 'image') ?? null;
    out.push({ item, use: latest('use'), creation: latest('utility'), pictures });
  }
  return out;
}

/** The pictures kept, every item's: for a picture's entry by its id (`state.media`). */
export const itemMediaOf = (s: ItemPictures): MediaEntry[] =>
  Object.values(s).flatMap((x) => x.pictures.map((p) => p.media));
