/**
 * The pictures the game shows, as `loregame-state` keeps them (docs/game-bots.md §6.2): each
 * entity's list of media, newest last, each one's bytes in the state node's files (MegaBotTron1999's
 * bot-os.md D149), named by their content hash, never in its `state` document.
 *
 * A picture is fetched once, at its entity's first sight heard live, through the account's `photo`
 * action (D151): a place's from its creation card (a season's generator outcome), else an arrival
 * or a `/v`; a guardian's (#31) from its creation's confirmation (a photo of it), else a turn that
 * fought it (a turn's answer shows the enemy met, not its story, §5). A player's profile picture
 * (#31) is fetched at each profile of theirs heard live with one, since a player may change it at
 * any time. A story's is its creation card's photo, the picture its turns show. Pure logic here: the schema of an entry, its id from its bytes, the file it is kept in,
 * whether an entity still wants a picture, and which parser event is a sight of which entity. The
 * fetching is the plugin's (src/plugins/loregame-state.ts).
 *
 * `media({ id })` answers the core's `MediaResult` (D153), as the account's `photo` does: a reader
 * cannot tell the state's files from the network.
 */
import { type BusEvent } from '@megabottron1999/core';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { keyOfRef, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';
import {
  GENERATED_EVENT,
  LOREGAME_PARSER,
  PLAYER_TURN_EVENT,
  PROFILE_EVENT,
  TRAVEL_EVENT,
} from '#src/plugins/loregame.ts';

/**
 * A picture fetched, as the state's reducer takes it: never published, the state hands it to its
 * reducer itself once the bytes are kept (src/plugins/loregame-state.ts), or as a seed gives it.
 */
export const MEDIA_EVENT = `${LOREGAME_PARSER}.media`;

/**
 * Where a picture was seen: a creation card (a season's or a story's generator outcome), an
 * arrival, a turn's answer (a guardian's, fought), a `/v`; a guardian's creation's confirmation
 * (#31); a player's profile (#31); or the exports (tools/media-seed); an item made usable's (#33):
 * the bot's answer to a `/usa` of it (`use`), or the content its player gave at its creation
 * (`utility`, `/generautilizzo`); a guardian's creation message forwarded to another bot, its
 * photo given by that bot (`forwarded`: a message the account never read, its chat and id empty).
 */
export const MEDIA_VIA = [
  'creation',
  'arrival',
  'turn',
  'v',
  'export',
  'confirmation',
  'profile',
  'use',
  'utility',
  'forwarded',
] as const;
export type MediaVia = (typeof MEDIA_VIA)[number];

export const mediaSourceSchema = z.object({
  chat: z.string().describe('The chat of the message it was in; empty for a forwarded one'),
  message: z.string().describe("The message's id; empty for a forwarded one"),
  via: z.enum(MEDIA_VIA).describe('What the message was'),
  at: z.string().describe('When it was said (ISO)'),
});

/**
 * What a picture is: an `image` kept (its bytes in the files); `other`, a message the account's
 * `photo` found no photo in (another kind of media: a picture sent as a file, an animation), kept
 * with its source alone; `unknown`, not fetched (no `photo` edge, or the fetch failed).
 */
export const MEDIA_KINDS = ['image', 'other', 'unknown'] as const;

export const mediaEntrySchema = z.object({
  id: z
    .string()
    .nullable()
    .describe('sha256:<hex> of its bytes, which names its file; none: no bytes kept'),
  kind: z.enum(MEDIA_KINDS),
  mime: z.string().optional().describe("An image's media type"),
  width: z.number().optional(),
  height: z.number().optional(),
  source: mediaSourceSchema,
});
export type MediaEntry = z.infer<typeof mediaEntrySchema>;

const ID = /^sha256:([0-9a-f]{64})$/u;

/** A picture's id: the SHA-256 of its bytes, `sha256:<hex>`. */
export function mediaIdOf(data: Uint8Array): string {
  return `sha256:${createHash('sha256').update(data).digest('hex')}`;
}

/**
 * The file a picture's bytes are kept in, `sha256-<hex>` (a file's name takes no colon, D149); none
 * for what is not a picture's id.
 */
export function mediaFileOf(id: string): string | undefined {
  const m = ID.exec(id);
  return m === null ? undefined : `sha256-${m[1] as string}`;
}

/**
 * Whether an entity still wants its picture: none of its entries is an image, nor a message found
 * to hold another kind of media (those not fetched are tried again at its next sight).
 */
export function wantsPicture(media: readonly MediaEntry[]): boolean {
  return media.every((m) => m.kind === 'unknown');
}

/**
 * The list with `entry`, in the order they were seen, newest last (a seed's, older, before those
 * seen live): a picture that changes is a new entry, the old kept; the same picture seen again (the
 * image next to it in time is the same) changes nothing, nor does a message already recorded.
 */
export function withMedia(media: readonly MediaEntry[], entry: MediaEntry): MediaEntry[] {
  if (
    media.some(
      (m) =>
        m.id === entry.id &&
        m.source.chat === entry.source.chat &&
        m.source.message === entry.source.message
    )
  )
    return [...media];
  const at = media.findIndex((m) => m.source.at > entry.source.at);
  const i = at < 0 ? media.length : at;
  if (entry.id !== null) {
    const before = media.slice(0, i).findLast((m) => m.kind === 'image');
    const after = media.slice(i).find((m) => m.kind === 'image');
    if (before?.id === entry.id || after?.id === entry.id) return [...media];
  }
  return [...media.slice(0, i), entry, ...media.slice(i)];
}

/**
 * The entities the state keeps pictures of: the places, the guardians and the players (#31), the
 * items made usable (#33), and the stories.
 */
export const MEDIA_ENTITIES = ['place', 'guardian', 'player', 'item', 'story'] as const;
export type MediaEntity = (typeof MEDIA_ENTITIES)[number];

/**
 * An entity whose picture an event shows: a place, by its code; a guardian, by its exact name; a
 * player, by the key of their reference (their id, else their username); an item made usable, by
 * its exact name (#33), with the player who used it or made it usable; a story, by its creation's
 * id (`<chat>/<message>`).
 */
export interface Sight {
  entity: MediaEntity;
  key: string;
  name: string;
  chat: string;
  message: string;
  via: MediaVia;
  at: string;
  /** An item's (#33): who used it, or made it usable, as the parser's event names them. */
  by?: { player: unknown; owner: boolean };
  /**
   * A use's shown through a link preview (#36): the page's URL (none if not told); absent for a
   * picture of the message's own.
   */
  url?: string | null;
}

const travelSight = z.looseObject({
  chat: z.string(),
  kind: z.enum(['arrived', 'here', 'refused']),
  place: z.object({ name: z.string(), code: z.string() }),
  answer: z.string().nullable().optional(),
});
const generatedSight = z.looseObject({
  chat: z.string(),
  kind: z.string(),
  name: z.string().nullable(),
  code: z.string().nullable(),
  answer: z.string().nullable().optional(),
  confirmation: z.string().nullable().optional(),
  media: z.string().nullable().optional(),
});

/** A profile (§5.5) as a sight of its player's picture: its message, and what it carries. */
export const profileSight = z.looseObject({
  chat: z.string(),
  player: playerRefSchema,
  message: z.string().nullable().optional(),
  media: z.string().nullable().optional(),
});

/**
 * Whether a profile event showed its player's picture (#31): `true`, its message carried media (a
 * photo, the picture); `false`, nothing; none when the event does not say (one before game-bots
 * 0.69.0, or an export's, whose messages tell no media).
 */
export function profileShows(e: BusEvent): boolean | undefined {
  const media = e['media'];
  if (media === undefined) return undefined;
  return media !== null;
}

const fightSight = z.looseObject({
  chat: z.string(),
  outcome: z.looseObject({
    fight: z.looseObject({ enemy: z.object({ name: z.string(), level: z.number() }) }).optional(),
  }),
  answer: z.string().nullable().optional(),
});

/**
 * The entity whose picture a parser event's message shows, and where: an arrival's and a `/v`'s
 * place (their answers are a photo of it), and a season made (its creation card); a guardian made
 * (its confirmation, a photo of it with the picture its player gave), and the guardian a turn
 * fought (#31: a turn's answer is a photo of the enemy met, not of its story nor its place [M]).
 * A story made shows its picture, where its outcome is a photo (`media`). A turn that met no enemy
 * shows its story too, but does not say which. A profile that carries
 * media shows its player's picture (#31, §5.5).
 */
export function sightOf(e: BusEvent): Sight | undefined {
  const at = new Date(e.t).toISOString();
  if (e.type === PROFILE_EVENT) {
    const p = profileSight.safeParse(e);
    if (!p.success || profileShows(e) !== true || typeof p.data.message !== 'string') return;
    const player = p.data.player as PlayerRef;
    const key = keyOfRef(player);
    return {
      entity: 'player',
      key,
      name: key,
      chat: p.data.chat,
      message: p.data.message,
      via: 'profile',
      at,
    };
  }
  if (e.type === PLAYER_TURN_EVENT) {
    const f = fightSight.safeParse(e);
    const enemy = f.success ? f.data.outcome.fight?.enemy : undefined;
    if (!f.success || enemy === undefined || typeof f.data.answer !== 'string') return;
    const { chat, answer } = f.data;
    return {
      entity: 'guardian',
      key: enemy.name,
      name: enemy.name,
      chat,
      message: answer,
      via: 'turn',
      at,
    };
  }
  if (e.type === TRAVEL_EVENT) {
    const t = travelSight.safeParse(e);
    if (!t.success || t.data.kind === 'refused' || typeof t.data.answer !== 'string') return;
    const { chat, place, answer } = t.data;
    const via = t.data.kind === 'arrived' ? 'arrival' : 'v';
    return { entity: 'place', key: place.code, name: place.name, chat, message: answer, via, at };
  }
  if (e.type === GENERATED_EVENT) {
    const g = generatedSight.safeParse(e);
    if (!g.success) return;
    if (g.data.kind === 'guardian') {
      const { chat, name, confirmation } = g.data;
      if (name === null || typeof confirmation !== 'string') return;
      return {
        entity: 'guardian',
        key: name,
        name,
        chat,
        message: confirmation,
        via: 'confirmation',
        at,
      };
    }
    if (g.data.kind === 'story') {
      const { chat, answer, media } = g.data;
      if (media !== 'photo' || typeof answer !== 'string') return;
      const key = `${chat}/${answer}`;
      return { entity: 'story', key, name: key, chat, message: answer, via: 'creation', at };
    }
    if (g.data.kind !== 'season' || typeof g.data.answer !== 'string') return;
    const { chat, name, code, answer } = g.data;
    if (name === null || code === null) return;
    return { entity: 'place', key: code, name, chat, message: answer, via: 'creation', at };
  }
  return undefined;
}

/**
 * The reducer's event of a picture fetched (or not) for an entity (`MEDIA_EVENT`); an item's (#33)
 * with `player` and `owner`, who used it or made it usable (its `player` a key once applied).
 */
export const mediaEventSchema = z.looseObject({
  entity: z.enum(MEDIA_ENTITIES),
  key: z.string(),
  name: z.string(),
  media: mediaEntrySchema,
});

/**
 * An image's size in pixels, read from its header: a JPEG's frame, a PNG's IHDR; none for another
 * kind, or a header not read.
 */
export function imageSize(data: Uint8Array): { width: number; height: number } | undefined {
  const u16 = (i: number): number => ((data[i] ?? 0) << 8) | (data[i + 1] ?? 0);
  const u32 = (i: number): number => u16(i) * 65536 + u16(i + 2);
  if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47)
    return data.length < 24 ? undefined : { width: u32(16), height: u32(20) };
  if (data[0] !== 0xff || data[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < data.length) {
    if (data[i] !== 0xff) return undefined;
    const marker = data[i + 1] as number;
    // A start of frame (SOF0–SOF15, but the DHT, JPG and DAC markers): its height, then its width.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
      return { width: u16(i + 7), height: u16(i + 5) };
    i += 2 + u16(i + 2);
  }
  return undefined;
}
