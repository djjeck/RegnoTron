/**
 * The guardians (#31, docs/game-bots.md §6.7): each guardian of the game the account has seen made
 * or fought this season, by its exact name, with its level and its pictures, as `loregame-state`
 * keeps it (`bestiary`). Pure: the section, the sightings that change it, and the backfill's
 * reading of the event log. Its author is its creation's (§6.4), joined when read.
 *
 * - **A guardian is seen** when a generator makes it (`loregame.generated` of kind `guardian`: its
 *   level, `L<n>`, and its confirmation's message, a photo of it with the picture its player gave)
 *   and when a turn fights it (`loregame.playerTurn` with a fight: the enemy the fight line names,
 *   its level, and the bot's answer, whose photo is the enemy's, not the story's [M], §5).
 * - **A forwarded creation** (`withForwardedGuardian`): a guardian made in a private chat the
 *   account never reads, whose creation message was forwarded to another bot, with its level and
 *   that message's photo, the state's `actions.bestiaryForwarded`.
 * - **Names are exact,** emoji and all, as the creations' are: the enemy a fight names is the
 *   guardian its outcome named [M: every enemy fought since 18 Nov 2026 whose creation the state
 *   knew, 15 of 15, by the same name and level].
 * - **Each entry:** its `level` as last told and when (`as_of`), when it was first seen (`first`),
 *   its creation's `confirmation` and its latest fight's answer (`fought`), each `{ chat, message,
 *   at }`, the ways to its picture, and its pictures (`media`, newest last, src/media.ts).
 * - **The backfill** (`sightingsInLog`): the fights and the guardians made in the event log, read
 *   once at the start after the migration to 0.68.0; a guardian made before 0.68.0 is given its
 *   confirmation by the flow (`loregame.flow`, since 0.66.0) of its player that closed at a
 *   guardian's confirmation, in its chat, within 15 minutes before its outcome.
 *
 * Guardians are named by players, anything, `__proto__` included.
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { GENERATION_WAIT_MS } from '#src/generators.ts';
import { type MediaEntry, mediaEntrySchema, withMedia } from '#src/media.ts';
import { type PlayerRef } from '#src/player-ref.ts';
import {
  FLOW_EVENT,
  GENERATED_EVENT,
  LOREGAME_PARSER,
  PLAYER_TURN_EVENT,
} from '#src/plugins/loregame.ts';

/**
 * The guardians a backfill found in the event log (#31): never published, handed to the reducer by
 * the node at its start, once. They add to what is kept, as each sighting live does.
 */
export const BESTIARY_EVENT = `${LOREGAME_PARSER}.bestiary`;

/** The parser's events a backfill reads: the fights, the guardians made, the flows' confirmations. */
export const BESTIARY_TYPES = [PLAYER_TURN_EVENT, GENERATED_EVENT, FLOW_EVENT] as const;

export const sourceSchema = z.object({
  chat: z.string(),
  message: z.string(),
  at: z.string().describe('When (ISO)'),
});
export type Source = z.infer<typeof sourceSchema>;

export const guardianSchema = z.object({
  level: z.number().nullable().describe('Its level (L<n>), as last told: a fight, its creation'),
  as_of: z.string().describe('When its level was last told (ISO)'),
  first: z.string().describe('When first seen this season, made or fought (ISO)'),
  confirmation: sourceSchema
    .nullable()
    .describe("Its creation's confirmation: a photo of it, the picture its player gave"),
  fought: sourceSchema
    .nullable()
    .describe("Its latest fight seen: the bot's answer to the turn, a photo of it"),
  media: z
    .array(mediaEntrySchema)
    .describe('Its pictures, newest last: each its id (its bytes in the files), where it was seen'),
});
export type Guardian = z.infer<typeof guardianSchema>;

export const bestiarySchema = z.record(z.string(), guardianSchema);
export type Bestiary = z.infer<typeof bestiarySchema>;

/** A guardian seen: made (`made`, its confirmation's message) or fought (`fight`, the answer's). */
export const sightingSchema = z.object({
  name: z.string(),
  level: z.number().nullable(),
  via: z.enum(['made', 'fight']),
  chat: z.string(),
  message: z.string().nullable(),
  at: z.string(),
});
export type Sighting = z.infer<typeof sightingSchema>;

export const bestiaryEventSchema = z.looseObject({ sightings: z.array(sightingSchema) });

const fightEvent = z.looseObject({
  chat: z.string(),
  outcome: z.looseObject({
    fight: z.looseObject({ enemy: z.object({ name: z.string(), level: z.number() }) }).optional(),
  }),
  answer: z.string().nullable().optional(),
});
const madeEvent = z.looseObject({
  chat: z.string(),
  kind: z.literal('guardian'),
  name: z.string(),
  code: z.string().nullable(),
  confirmation: z.string().nullable().optional(),
});

/** A guardian's level from its code (`L3`), if it is one. */
const levelOf = (code: string | null): number | null => {
  const m = /^L(\d+)$/u.exec(code ?? '');
  return m === null ? null : Number(m[1]);
};

/** The guardian a parser event shows: made (a generator's outcome), or fought (a turn); none else. */
export function guardianSightingOf(e: BusEvent): Sighting | undefined {
  const at = new Date(e.t).toISOString();
  if (e.type === PLAYER_TURN_EVENT) {
    const f = fightEvent.safeParse(e);
    const enemy = f.success ? f.data.outcome.fight?.enemy : undefined;
    if (!f.success || enemy === undefined) return undefined;
    const message = f.data.answer ?? null;
    return { name: enemy.name, level: enemy.level, via: 'fight', chat: f.data.chat, message, at };
  }
  if (e.type === GENERATED_EVENT) {
    const g = madeEvent.safeParse(e);
    if (!g.success) return undefined;
    const { name, code, chat } = g.data;
    const message = g.data.confirmation ?? null;
    return { name, level: levelOf(code), via: 'made', chat, message, at };
  }
  return undefined;
}

const ms = (iso: string): number => Date.parse(iso);

/** `record[key]`, if it is its own. */
const own = (b: Bestiary, key: string): Guardian | undefined =>
  Object.hasOwn(b, key) ? b[key] : undefined;

/** `b` with `name` set to `g`, as an own property whatever the name. */
function withGuardian(b: Bestiary, name: string, g: Guardian): Bestiary {
  const next = { ...b };
  Object.defineProperty(next, name, {
    value: g,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return next;
}

/** A guardian first seen at `at`, nothing known of it yet. */
const fresh = (at: string): Guardian => ({
  level: null,
  as_of: at,
  first: at,
  confirmation: null,
  fought: null,
  media: [],
});

/** The later of a source kept and one told, by its time (the kept on a tie). */
const later = (kept: Source | null, told: Source): Source =>
  kept === null || ms(told.at) > ms(kept.at) ? told : kept;

/**
 * The bestiary with `s` seen: its level, if the latest told; its first sighting, the earliest; its
 * confirmation or its fight's answer, the latest. The same sighting again changes nothing (the
 * section is the same object), so a backfill and the live log may tell one twice.
 */
export function withSighting(b: Bestiary, s: Sighting): Bestiary {
  const was = own(b, s.name);
  const g = was ?? fresh(s.at);
  let next: Guardian = g;
  const newer = ms(s.at) > ms(g.as_of) || (ms(s.at) === ms(g.as_of) && g.level !== s.level);
  if (s.level !== null && (g.level === null || newer))
    next = { ...next, level: s.level, as_of: s.at };
  if (ms(s.at) < ms(next.first)) next = { ...next, first: s.at };
  if (s.message !== null) {
    const told = { chat: s.chat, message: s.message, at: s.at };
    const field = s.via === 'made' ? 'confirmation' : 'fought';
    const kept = later(next[field], told);
    if (kept !== next[field]) next = { ...next, [field]: kept };
  }
  return was !== undefined && next === was ? b : withGuardian(b, s.name, next);
}

/** The bestiary with a picture of `name`'s: added to its list, newest last (src/media.ts). */
export function withGuardianMedia(b: Bestiary, name: string, entry: MediaEntry): Bestiary {
  const g = own(b, name) ?? fresh(entry.source.at);
  const media = withMedia(g.media, entry);
  if (media.length === g.media.length && own(b, name) !== undefined) return b;
  return withGuardian(b, name, { ...g, media });
}

/** A guardian a creation message forwarded to another bot names: its level, and its picture. */
export interface ForwardedGuardian {
  name: string;
  level: number;
  /** The message's original time (ISO). */
  at: string;
  /** Its photo, its bytes in the files: its entry (src/media.ts). */
  media?: MediaEntry | undefined;
}

/** A forwarded guardian, as the reducer's event carries it. */
const forwardedEvent = z.looseObject({
  name: z.string().min(1),
  level: z.string().regex(/^L\d+$/u),
  at: z.string().refine((v) => !Number.isNaN(Date.parse(v))),
  media: mediaEntrySchema.optional(),
});

/** The forwarded guardian an event tells of, if it is one. */
export function forwardedGuardianOf(e: BusEvent): ForwardedGuardian | undefined {
  const f = forwardedEvent.safeParse(e);
  if (!f.success) return undefined;
  const { name, level, at, media } = f.data;
  const told = { name, level: Number(level.slice(1)), at: new Date(ms(at)).toISOString() };
  return media === undefined ? told : { ...told, media };
}

/**
 * The bestiary with a guardian a forwarded creation names: one it lacks added, its level, `first`
 * and `as_of` the message's time, its picture if given; one it knows keeps its level, `first` and
 * `as_of` (its level set, if none was told), and is given the picture if it has none. The same
 * again changes nothing (the section is the same object).
 */
export function withForwardedGuardian(b: Bestiary, f: ForwardedGuardian): Bestiary {
  const was = own(b, f.name);
  let next: Guardian = was ?? { ...fresh(f.at), level: f.level };
  if (next.level === null) next = { ...next, level: f.level, as_of: f.at };
  if (f.media !== undefined && pictureOf(next) === null)
    next = { ...next, media: withMedia(next.media, f.media) };
  return next === was ? b : withGuardian(b, f.name, next);
}

/**
 * The guardians seen since `since` (ISO): a new start (a rebuild's) drops those whose every
 * sighting came before it; none, every one.
 */
export function bestiarySince(b: Bestiary, since: string | null): Bestiary {
  if (since === null) return b;
  const from = ms(since);
  const latest = (g: Guardian): number =>
    Math.max(
      ms(g.as_of),
      ms(g.first),
      ...[g.confirmation, g.fought].map((x) => (x === null ? 0 : ms(x.at)))
    );
  const kept = Object.entries(b).filter(([, g]) => latest(g) >= from);
  if (kept.length === Object.keys(b).length) return b;
  return kept.reduce<Bestiary>((out, [name, g]) => withGuardian(out, name, g), {});
}

/** A guardian's latest picture kept, if any. */
export const pictureOf = (g: Guardian): MediaEntry | null =>
  g.media.findLast((m) => m.kind === 'image') ?? null;

/** Where to fetch a guardian's picture from: its confirmation, the picture its player gave, else its latest fight. */
export const pictureSourceOf = (g: Guardian): (Source & { via: 'confirmation' | 'turn' }) | null =>
  g.confirmation !== null
    ? { ...g.confirmation, via: 'confirmation' }
    : g.fought !== null
      ? { ...g.fought, via: 'turn' }
      : null;

const flowEvent = z.looseObject({
  chat: z.string(),
  player: z.unknown().optional(),
  open: z.literal(false),
  flow: z.literal('guardian'),
  step: z.literal('confirmation'),
  message: z.string(),
});

/**
 * The guardians the event log `entries` tell of (the backfill, #31), in their order: each fight,
 * and each guardian made, its confirmation its outcome's own (since 0.68.0), else the message of
 * its player's guardian flow that closed at its confirmation in its chat, the latest within 15
 * minutes before the outcome (since 0.66.0), each flow given to one guardian only.
 */
export function sightingsInLog(entries: readonly BusEvent[]): Sighting[] {
  const out: Sighting[] = [];
  const confirmations: { t: number; chat: string; who: string; message: string }[] = [];
  const used = new Set<number>();
  for (const e of [...entries].sort((a, b) => a.t - b.t)) {
    if (e.type === FLOW_EVENT) {
      const f = flowEvent.safeParse(e);
      if (f.success)
        confirmations.push({
          t: e.t,
          chat: f.data.chat,
          who: JSON.stringify(f.data.player ?? null),
          message: f.data.message,
        });
      continue;
    }
    const s = guardianSightingOf(e);
    if (s === undefined) continue;
    if (s.via === 'made' && s.message === null) {
      const who = JSON.stringify(e['player'] ?? null);
      const i = confirmations.findLastIndex(
        (c) => c.chat === s.chat && c.who === who && c.t <= e.t && e.t - c.t <= GENERATION_WAIT_MS
      );
      if (i >= 0 && !used.has(i)) {
        used.add(i);
        out.push({ ...s, message: (confirmations[i] as { message: string }).message });
        continue;
      }
    }
    out.push(s);
  }
  return out;
}

/** A guardian as a reader is given it: its name, level, author (its creation's), and picture. */
export interface GuardianView {
  name: string;
  level: number | null;
  /** When its level was last told; when it was made, for one only its creation tells of. */
  as_of: string;
  first: string;
  /** Its author, by reference: its creation's (§6.4); none if not known. */
  author: PlayerRef | null;
  /** Its creation's id (`state.creation({ id })`); none if not known. */
  creation: string | null;
  /** The place it was made at, by its code: its creation's; none if not known. */
  place: string | null;
  /** Its latest picture kept: `state.media({ id })` gives its bytes; none if none kept. */
  picture: MediaEntry | null;
  media: MediaEntry[];
  confirmation: Source | null;
  fought: Source | null;
}

/** A guardian's creation, as the bestiary joins it: its id, name, code, time and author. */
export interface MadeGuardian {
  id: string;
  name: string | null;
  code: string | null;
  at: string;
  author: { player: PlayerRef | null };
  place?: string | null | undefined;
}

/**
 * Every guardian known (#31), the earliest first: each the bestiary keeps, and each creation of a
 * guardian it does not (one amended in, never seen made); its author its creation's, the season's
 * earliest of its name. `name`, one by its exact name; `authored`, those whose creation is one of
 * these (an author's).
 */
export function guardiansOf(
  b: Bestiary,
  made: readonly MadeGuardian[],
  filter: { name?: string | undefined; authored?: readonly MadeGuardian[] | undefined } = {}
): GuardianView[] {
  const creationOf = new Map<string, MadeGuardian>();
  for (const c of made) if (c.name !== null && !creationOf.has(c.name)) creationOf.set(c.name, c);
  const names = new Set([...Object.keys(b), ...creationOf.keys()]);
  const mine =
    filter.authored === undefined
      ? undefined
      : new Set(filter.authored.flatMap((c) => (c.name === null ? [] : [c.name])));
  const out: GuardianView[] = [];
  for (const name of names) {
    if (filter.name !== undefined && name !== filter.name) continue;
    if (mine !== undefined && !mine.has(name)) continue;
    const c = creationOf.get(name);
    const g = own(b, name) ?? {
      ...fresh(c?.at ?? ''),
      level: levelOf(c?.code ?? null),
    };
    out.push({
      name,
      level: g.level,
      as_of: g.as_of,
      first: c !== undefined && ms(c.at) < ms(g.first) ? c.at : g.first,
      author: c?.author.player ?? null,
      creation: c?.id ?? null,
      place: c?.place ?? null,
      picture: pictureOf(g),
      media: g.media,
      confirmation: g.confirmation,
      fought: g.fought,
    });
  }
  return out.sort((x, y) => ms(x.first) - ms(y.first) || (x.name < y.name ? -1 : 1));
}
