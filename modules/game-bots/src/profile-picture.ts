/**
 * A player's profile picture (#31, docs/game-bots.md §5.5, §6.1), as `loregame-state` keeps it in
 * each player's `picture`. Pure: the record, the profiles and the pictures fetched that change it,
 * and its read.
 *
 * - **A profile is a photo,** its caption the profile's lines: the picture is the player's profile
 *   picture, which they may change at any time [owner]. So each profile the account reads, in any
 *   chat, tells the picture as of its time: the one it carries, or none.
 * - **The record:** the latest profile seen (`seen`), whether it carried a picture (`shown`) and its
 *   message (`message`, to fetch it from); the picture as last seen (`current`, an entry of
 *   src/media.ts, or none) and when (`as_of`); and every picture kept (`media`, newest last).
 * - **Seen without a picture**, the record says so: none, as of that profile (`current` none,
 *   `as_of` its time), so a picture since removed is known.
 * - **Seen with one,** the picture is fetched (the plugin's, through `photo`): the entry it gives
 *   is the picture as of that profile, unless a later profile already told otherwise. Until then,
 *   `current` is the picture as last fetched, and `seen` after `as_of` tells it may be stale.
 */
import { z } from 'zod';
import { type MediaEntry, mediaEntrySchema, withMedia } from '#src/media.ts';
import { type PlayerRef } from '#src/player-ref.ts';

export const pictureSchema = z
  .object({
    seen: z.string().describe('When a profile of theirs was last seen (ISO)'),
    shown: z.boolean().describe('Whether that profile carried a picture'),
    message: z
      .object({ chat: z.string(), message: z.string(), at: z.string() })
      .nullable()
      .describe("That profile's message, its picture's; none without a picture, or an id"),
    current: mediaEntrySchema
      .nullable()
      .describe('Their picture as last seen: none, if the profile showed none (or none fetched)'),
    as_of: z
      .string()
      .nullable()
      .describe(
        'When `current` was last seen so: the latest profile it was fetched from, or shown none by'
      ),
    media: z
      .array(mediaEntrySchema)
      .describe('Every picture of theirs kept, newest last: each its id (its bytes in the files)'),
  })
  .nullable()
  .describe(
    'Their profile picture (#31), as their profiles show it; none before a profile with media'
  );
export type Picture = z.infer<typeof pictureSchema>;

const ms = (iso: string | null): number =>
  iso === null ? Number.NEGATIVE_INFINITY : Date.parse(iso);

/**
 * The record after a profile seen at `at` (ISO): with a picture (`shown`, its message's, if it has
 * an id), or none. A profile older than the latest seen changes nothing but, shown none, the
 * picture as of then if that is newer than the one held.
 */
export function withProfileSeen(
  p: Picture,
  at: string,
  shown: boolean,
  message: { chat: string; message: string } | null
): Picture {
  const was = p ?? { seen: at, shown, message: null, current: null, as_of: null, media: [] };
  let next = was;
  if (p === null || ms(at) >= ms(was.seen))
    next = {
      ...next,
      seen: at,
      shown,
      message: shown && message !== null ? { ...message, at } : null,
    };
  if (!shown && ms(at) >= ms(next.as_of)) next = { ...next, current: null, as_of: at };
  return next;
}

/**
 * The record after a picture fetched from a profile of theirs (`entry.source.at`, its time): kept in
 * `media` (src/media.ts's `withMedia`: the same picture seen again is one), and their picture as of
 * then unless a later profile told otherwise. A record none yet is made from it (a rebuild's).
 */
export function withProfileMedia(p: Picture, entry: MediaEntry): Picture {
  const at = entry.source.at;
  const was = p ?? { seen: at, shown: true, message: null, current: null, as_of: null, media: [] };
  const media = withMedia(was.media, entry);
  const c = was.current;
  // The same message's picture told again: nothing new.
  const told =
    c !== null &&
    c.id === entry.id &&
    c.source.chat === entry.source.chat &&
    c.source.message === entry.source.message;
  const newer = !told && ms(at) >= ms(was.as_of);
  if (p !== null && !newer && media.length === was.media.length) return p;
  return { ...was, media, ...(newer ? { current: entry, as_of: at } : {}) };
}

/** Of two records of one player (kept by a username, then an id): the one seen later. */
export function laterPicture(a: Picture, b: Picture): Picture {
  if (a === null) return b;
  if (b === null) return a;
  return ms(b.seen) > ms(a.seen) ? b : a;
}

/** A player's profile picture, as a reader is given it (`state.profilePicture`). */
export interface ProfilePictureView {
  player: PlayerRef | null;
  /** Their picture as last seen: its id for `state.media({ id })`; none, shown none (or not fetched). */
  picture: MediaEntry | null;
  /** When it was last seen so; none if no picture was fetched nor any profile seen without one. */
  as_of: string | null;
  /** When a profile of theirs was last seen: after `as_of`, its picture is not fetched (yet). */
  seen: string;
  /** Whether that profile carried a picture. */
  shown: boolean;
  /** Every picture of theirs kept, newest last. */
  media: MediaEntry[];
}

/** The read of `p`, the record of `player`'s: none before a profile with media. */
export function profilePictureView(
  player: PlayerRef | null,
  p: Picture
): ProfilePictureView | null {
  if (p === null) return null;
  return {
    player,
    picture: p.current,
    as_of: p.as_of,
    seen: p.seen,
    shown: p.shown,
    media: p.media,
  };
}
