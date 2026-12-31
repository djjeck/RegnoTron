/**
 * Who created what this season (#20, docs/game-bots.md §6.4): each thing a generator made
 * (§5.13), with its author, as `loregame-state` keeps it. Pure: the state's section, and how it
 * changes.
 *
 * - **Each creation is kept by a unique id:** its outcome's message, `<chat>/<message>` (an export
 *   in JSON names a chat as the connector does, so a creation seeded and the same heard live are
 *   one). One whose message is not known (an amendment's, or an outcome without its id) is kept by
 *   its kind and what it is called: `<kind>:<name>`, a story `story:<text>`.
 * - **What it is called** identifies it too: its exact name (emoji and all, never matched loosely:
 *   two names a letter apart are two things), or a story's text, which names nothing else. A name
 *   is the game's at any time, so the season's earliest by a name is the one the name means; a
 *   copy (a blueprint duplicated, equipment assembled again) is another creation of the same name.
 * - **The same creation told twice is one:** by its id; else by its kind and name or text, an
 *   amendment's entry at any time, and within two minutes one told otherwise (a seed whose chat is
 *   named by its title, an HTML export's; a message not known). Merged, it keeps the message, the
 *   earliest time, and its author: an amended one always, else the one with an id.
 * - **The author is amendable** (`amended`): a creation in a private chat is never seen, so its
 *   author is learned later; each change is kept (`history`), and no seed or replay overrides it.
 *
 * Creations and players are named by players, anything, `__proto__` included.
 */
import { z } from 'zod';
import { laterSaved, type Saved, savedAtFirst, savedSchema, withFile } from '#src/contents.ts';
import { contentSchema, FLOW_KINDS, type UtilityContent } from '#src/generators.ts';
import { type MediaEntry, mediaEntrySchema } from '#src/media.ts';
import { isUsername, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';

/**
 * What a generator makes; a recipe created (`/generaricetta`, #24) too: its name, its description as
 * `text`, what it gives.
 */
export const CREATION_KINDS = FLOW_KINDS;
export type CreationKind = (typeof CREATION_KINDS)[number];

export const authorSchema = z.object({
  player: playerRefSchema
    .nullable()
    .describe(
      'Who: their id, else their username until their id is known; none if not known: its outcome was seen, and whose it was could not be told'
    ),
  via: z
    .enum(['seen', 'amended'])
    .describe('How it is known: their outcome seen (live, or in an export), or amended since'),
});
export type Author = z.infer<typeof authorSchema>;

export const creationSchema = z.object({
  kind: z.enum(CREATION_KINDS),
  name: z.string().nullable().describe('What it is called; none for a story'),
  code: z
    .string()
    .nullable()
    .describe("An item's rarity, a guardian's level, a season's code, a story's place"),
  text: z
    .string()
    .nullable()
    .describe("A story's text, as its confirmation recited it; a recipe's description (#24)"),
  gives: z
    .string()
    .nullable()
    .optional()
    .describe(
      "A recipe: the item it makes, credited to its author (#24); none for another kind. The game's secret until the recipe is made: never shown to players"
    ),
  what: z
    .string()
    .nullable()
    .optional()
    .describe(
      "An item made usable: what it holds, as its confirmation named it, in the bot's words (il messaggio, l'audio, lo script, la GIF, l'immagine); none if not named (#33); absent for another kind"
    ),
  place: z
    .string()
    .nullable()
    .optional()
    .describe(
      'A guardian: the place it was made at, by its code, where its player stood; none if not known; absent for another kind'
    ),
  content: contentSchema
    .nullable()
    .optional()
    .describe('An item made usable: what it holds; none if not heard; absent for another kind'),
  saved: savedSchema
    .optional()
    .describe(
      "An item made usable: the bytes of what it holds, in the node's files; absent for a text, or while what it holds is not known"
    ),
  tags: z
    .array(z.string())
    .optional()
    .describe('An item: the tags its outcome gave after its rarity; absent if not told'),
  level: z
    .object({ low: z.number(), high: z.number() })
    .nullable()
    .optional()
    .describe('An item: the level range its outcome gave; absent if not told'),
  media: z
    .array(mediaEntrySchema)
    .optional()
    .describe(
      "A story: its picture, its outcome's photo (docs/game-bots.md §6.2), `unknown` until fetched; absent without one, or for another kind"
    ),
  at: z.string().describe('When it was made (an amendment that says none: when amended)'),
  chat: z.string().nullable().describe("Its outcome's chat; none if not seen"),
  message: z
    .string()
    .nullable()
    .describe("Its outcome's message id (its picture's); none if not seen"),
  source: z
    .enum(['live', 'export', 'amended'])
    .describe('How it was first known: heard, seeded from an export, or an amendment'),
  author: authorSchema,
  history: z
    .array(
      z.object({
        before: authorSchema.describe('The author until then'),
        at: z.string().describe('When amended'),
        reason: z.string().describe('Why, as the amendment said'),
      })
    )
    .describe('Each amendment of its author, oldest first'),
});
export type Creation = z.infer<typeof creationSchema>;
export type Creations = Record<string, Creation>;

/** Two of the same creation are told this far apart at most: an export's minute and its replay. */
export const SAME_WITHIN_MS = 2 * 60_000;

/** What a creation is called: its name, else a story's text. */
export const labelOf = (c: Pick<Creation, 'name' | 'text'>): string | null => c.name ?? c.text;

/** A creation's id: its outcome's message, else its kind and what it is called, else when made. */
export function creationIdOf(
  c: Pick<Creation, 'kind' | 'name' | 'text' | 'chat' | 'message' | 'at'>
): string {
  if (c.chat !== null && c.message !== null) return `${c.chat}/${c.message}`;
  return `${c.kind}:${labelOf(c) ?? c.at}`;
}

const ownOf = <V>(record: Record<string, V>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

function withKey<V>(record: Record<string, V>, key: string, value: V): Record<string, V> {
  const next = { ...record };
  Object.defineProperty(next, key, { value, enumerable: true, writable: true, configurable: true });
  return next;
}

/** The creations in time order, the earliest first (by id where two share a time). */
export const ordered = (all: Creations): [string, Creation][] =>
  Object.entries(all).sort(([a, x], [b, y]) =>
    x.at === y.at ? (a < b ? -1 : 1) : x.at < y.at ? -1 : 1
  );

/** The id of the creation `c` is in `all`, if one: by its id, else by its kind and label (above). */
export function sameAs(all: Creations, c: Creation): string | undefined {
  const id = creationIdOf(c);
  if (Object.hasOwn(all, id)) return id;
  const label = labelOf(c);
  if (label === null) return undefined;
  const t = Date.parse(c.at);
  return ordered(all).find(
    ([, k]) =>
      k.kind === c.kind &&
      labelOf(k) === label &&
      // An amendment's, its outcome not seen: whenever it was made.
      ((k.source === 'amended' && k.message === null) ||
        // Told otherwise (an export's chat by its title, a message not known): within two minutes.
        ((k.chat !== c.chat || k.message === null || c.message === null) &&
          Math.abs(Date.parse(k.at) - t) <= SAME_WITHIN_MS))
  )?.[0];
}

/** The author of two tellings of a creation: an amended one, else one with an id, else one known. */
function authorOf(kept: Author, told: Author): Author {
  if (kept.via === 'amended') return kept;
  if (told.via === 'amended') return told;
  if (kept.player === null) return told;
  return kept.player.id === undefined && told.player?.id !== undefined ? told : kept;
}

/**
 * What an item made usable holds, as two tellings of it say: one sure over one that is not; else
 * what `was` lacks filled from `told`, where both are of the same message.
 */
function mergedContent(
  was: UtilityContent | null | undefined,
  told: UtilityContent | null | undefined
): UtilityContent | null | undefined {
  if (was?.unsure === true && told != null && told.unsure !== true) return told;
  if (was == null || told == null || was.chat !== told.chat || was.message !== told.message)
    return was ?? told;
  return {
    ...was,
    media: was.media ?? told.media,
    kind: was.kind === undefined || was.kind === 'other' ? (told.kind ?? was.kind) : was.kind,
    text: was.text ?? told.text,
    file: was.file ?? told.file,
    url: was.url ?? told.url,
    output: was.output ?? told.output,
  };
}

/** `all` with `c` kept: new, or merged into the one it is (its message, the earliest time, the author). */
export function withCreation(all: Creations, c: Creation): Creations {
  const id = sameAs(all, c);
  const was = id === undefined ? undefined : ownOf(all, id);
  if (id === undefined || was === undefined) return withKey(all, creationIdOf(c), c);
  const merged: Creation = {
    ...was,
    name: was.name ?? c.name,
    code: was.code ?? c.code,
    text: was.text ?? c.text,
    at: was.source === 'amended' && was.message === null ? c.at : c.at < was.at ? c.at : was.at,
    chat: was.chat ?? c.chat,
    message: was.message ?? c.message,
    author: authorOf(was.author, c.author),
  };
  const gives = was.gives ?? c.gives;
  if (gives !== undefined) merged.gives = gives;
  const what = was.what ?? c.what;
  if (what !== undefined) merged.what = what;
  const place = was.place ?? c.place;
  if (place !== undefined) merged.place = place;
  const content = mergedContent(was.content, c.content);
  if (content !== undefined) merged.content = content;
  // Another message's: its own bytes, not the earlier's.
  const same = was.content == null || content?.message === was.content.message;
  const saved = (same ? was.saved : undefined) ?? c.saved ?? savedAtFirst(content).saved;
  if (!same) delete merged.saved;
  if (saved !== undefined) merged.saved = saved;
  const tags = was.tags ?? c.tags;
  if (tags !== undefined) merged.tags = tags;
  const level = was.level ?? c.level;
  if (level !== undefined) merged.level = level;
  const media = was.media ?? c.media;
  if (media !== undefined) merged.media = media;
  if (JSON.stringify(merged) === JSON.stringify(was)) return all;
  // Its message now known: kept by it, its id from its message.
  const next = creationIdOf(merged);
  if (next === id) return withKey(all, id, merged);
  const { [id]: _, ...rest } = all;
  return withKey(rest, next, merged);
}

/**
 * `all` with a picture of the creation `id`'s (a story's): one of a message kept already replaces
 * it, but one not fetched (`unknown`); `all` itself if it changes nothing, or `id` is not kept.
 */
export function withCreationMedia(all: Creations, id: string, entry: MediaEntry): Creations {
  const was = ownOf(all, id);
  if (was === undefined) return all;
  const { chat, message } = entry.source;
  const same = (m: MediaEntry): boolean => m.source.chat === chat && m.source.message === message;
  const media = was.media ?? [];
  const kept = media.find(same);
  if (
    kept !== undefined &&
    (entry.kind === 'unknown' || (kept.id === entry.id && kept.kind === entry.kind))
  )
    return all;
  return withKey<Creation>(all, id, { ...was, media: [...media.filter((m) => !same(m)), entry] });
}

/**
 * `all` with what the item made usable of creation `id` holds, as the log or a seed tells it, where
 * not known, or not sure and now told surely: its file wanted. `all` itself if known, or `id` is no
 * such creation.
 */
export function withContent(all: Creations, id: string, content: UtilityContent): Creations {
  const was = ownOf(all, id);
  if (was?.kind !== 'utility' || (was.content != null && was.content.unsure !== true)) return all;
  if (was.content != null && content.unsure === true) return all;
  const { saved: _, ...rest } = was;
  return withKey<Creation>(all, id, {
    ...rest,
    content: contentSchema.parse(content),
    ...savedAtFirst(content),
  });
}

/** `all` with the bytes of what creation `id` holds as `saved` tells; `all` itself if it adds none. */
export function withSaved(all: Creations, id: string, saved: Saved): Creations {
  const was = ownOf(all, id);
  if (was?.content == null) return all;
  const now = laterSaved(was.saved, saved);
  if (JSON.stringify(now) === JSON.stringify(was.saved)) return all;
  return withKey<Creation>(all, id, { ...was, content: withFile(was.content, now), saved: now });
}

/** Which creation an amendment names: by its id, or its kind and name, or a story's text. */
export interface CreationRef {
  id?: string | undefined;
  kind?: CreationKind | undefined;
  name?: string | undefined;
  text?: string | undefined;
}

/** The id of the creation `ref` names, if one: by id, else the season's earliest of its kind and label. */
export function findCreation(all: Creations, ref: CreationRef): string | undefined {
  if (ref.id !== undefined) return Object.hasOwn(all, ref.id) ? ref.id : undefined;
  const label = ref.name ?? ref.text;
  if (ref.kind === undefined || label === undefined) return undefined;
  return ordered(all).find(
    ([, c]) =>
      c.kind === ref.kind && (ref.name === undefined ? c.text === label : c.name === ref.name)
  )?.[0];
}

/**
 * `all` with the author of the creation `ref` names set to `author` (amended, at `at`, for
 * `reason`), the one before kept in its history; a creation not kept is added, its message not
 * known, made `made` (when amended, without). None if `ref` names nothing it could add.
 */
export function amended(
  all: Creations,
  ref: CreationRef,
  author: PlayerRef,
  at: string,
  reason: string,
  made?: string
): { creations: Creations; id: string } | undefined {
  const id = findCreation(all, ref);
  const was = id === undefined ? undefined : ownOf(all, id);
  const to: Author = { player: author, via: 'amended' };
  if (id !== undefined && was !== undefined) {
    const history = [...was.history, { before: was.author, at, reason }];
    return { creations: withKey(all, id, { ...was, author: to, history }), id };
  }
  if (ref.id !== undefined || ref.kind === undefined) return undefined;
  const label = ref.kind === 'story' ? { name: null, text: ref.text ?? ref.name ?? null } : null;
  const c: Creation = {
    kind: ref.kind,
    name: label === null ? (ref.name ?? null) : null,
    code: null,
    text: label === null ? null : label.text,
    at: made ?? at,
    chat: null,
    message: null,
    source: 'amended',
    author: to,
    history: [],
  };
  if (labelOf(c) === null) return undefined;
  const key = creationIdOf(c);
  return { creations: withKey(all, key, c), id: key };
}

/** The creations made at or after `since` (all, without one). */
export function madeSince(all: Creations, since: string | null): Creations {
  if (since === null) return all;
  const from = Date.parse(since);
  const kept = Object.entries(all).filter(([, c]) => Date.parse(c.at) >= from);
  return kept.length === Object.keys(all).length ? all : Object.fromEntries(kept);
}

/**
 * `all` with each author, in its history too, the person `swap` gives for them: `all` itself if
 * `swap` gives each the reference it was handed.
 */
export function withAuthors(
  all: Creations,
  swap: (r: PlayerRef | null) => PlayerRef | null
): Creations {
  const of = (a: Author): Author => {
    const player = swap(a.player);
    return player === a.player ? a : { ...a, player };
  };
  let next = all;
  for (const [key, c] of Object.entries(all)) {
    const author = of(c.author);
    const changed = c.history.some((h) => of(h.before) !== h.before);
    if (author === c.author && !changed) continue;
    const history = changed ? c.history.map((h) => ({ ...h, before: of(h.before) })) : c.history;
    next = withKey<Creation>(next, key, { ...c, author, history });
  }
  return next;
}

/**
 * `all` with every author known by `username` alone (any case) now known by `id` instead, in its
 * history too: the username swapped for the id once known.
 */
export const linkedAuthors = (all: Creations, id: string, username: string): Creations =>
  withAuthors(all, (r) => (isUsername(r, username) ? { id } : r));
