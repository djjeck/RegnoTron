/**
 * The game's history, from exports (#21, docs/game-bots.md §6.5): what `loregame-state` rebuilds
 * itself from, with its own event log, when its store holds one. Pure.
 *
 * - **A history** is every parser event a replay of Telegram Desktop exports gave
 *   (tools/lore-history), with each exported chat's span: its first and last message's times.
 * - **The merge** (`mergeHistory`): per fact (a message's event of a type). One the log saw edited
 *   (more than one event of it), or an ingredient picker's (its buttons, which no export has), is
 *   the log's; one both read once is the history's, read by the parser of the day, with the live
 *   account's people where the log names them by id. Both name
 *   people by reference alone (src/player-ref.ts, game-bots 0.67.0): an event of the form before it
 *   is refused by the state. Within an exported chat's span, the history adds the facts of messages the
 *   log holds none of (a gap, the instance down; or one not read live), and the events of no message;
 *   a chat no export holds is the log's alone, and an event of no exported chat the history's only
 *   before the log's first.
 * - **Kept across a rebuild** (`keptAcross`): what no message tells, from the state before it: each
 *   amended author, every amendment again in order (a creation an amendment added, added again by
 *   its first author; by the creation's kind and name, or story text,
 *   so that it finds the same creation under the id the rebuild gives it), the places', the
 *   guardians', the profile pictures', the stories' and the items' (#33) pictures' entries, and what
 *   the items made usable hold, with its files' (the files stay in the store).
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { savedSchema } from '#src/contents.ts';
import { contentSchema } from '#src/generators.ts';
import { mediaEntrySchema } from '#src/media.ts';
import { playerRefSchema } from '#src/player-ref.ts';
import { INGREDIENTS_EVENT } from '#src/plugins/loregame.ts';

/** The document of the node's store a history is put in: taken at the next start, then removed. */
export const HISTORY = 'history';
/** The document the state before a rebuild is kept in, until the next rebuild. */
export const BEFORE_HISTORY = 'state-before-history';
/** The history's format: a node refuses another. */
export const HISTORY_FORMAT = 1;

export const historySchema = z.object({
  format: z.literal(HISTORY_FORMAT),
  version: z.string().describe('The game-bots version that read the exports'),
  made: z.string().describe('When (ISO)'),
  since: z.string().nullable().describe("The exports' first time kept (ISO): the season's start"),
  chats: z
    .record(z.string(), z.object({ from: z.number(), until: z.number() }))
    .describe("Each exported chat's span: its first and last message's times (ms)"),
  events: z.array(z.looseObject({ type: z.string(), t: z.number() })),
});
export type History = z.infer<typeof historySchema>;

/** An entry of the log, as `ctx.events.after` gives it; a history's has no place in it. */
export interface Entry {
  entry: { type: string; t: number; [field: string]: unknown };
  at: unknown;
}

/** The fields an event names a person in, by reference: a player, a gift's receiver, a leader. */
const PEOPLE = ['player', 'to', 'leader'] as const;

/**
 * A fact's key, the same in the log and a history: its type, its chat and its message (the bot's
 * answer it was read from, else the message itself); none for an event of no message.
 */
const factKeyOf = (e: { type: string; [k: string]: unknown }): string | undefined => {
  const m = e['answer'] ?? e['message'];
  return typeof m === 'string' ? [e.type, String(e['chat']), m].join('\n') : undefined;
};

/** The id a reference gives, if one. */
const idOf = (v: unknown): string | undefined => {
  const id = (v as { id?: unknown } | null | undefined)?.id;
  return typeof id === 'string' ? id : undefined;
};

/**
 * A history's event naming each person as the logged one of the same fact does, where it gives
 * their id; and with the media its message carried (a profile's picture, #31), which an export
 * does not tell, as the log's.
 */
function withPeopleOf(told: BusEvent, logged: { [k: string]: unknown }): BusEvent {
  let out: Record<string, unknown> | undefined;
  for (const field of PEOPLE) {
    const id = idOf(logged[field]);
    if (id !== undefined && id !== idOf(told[field])) (out ??= { ...told })[field] = { id };
  }
  if (!Object.hasOwn(told, 'media') && Object.hasOwn(logged, 'media'))
    (out ??= { ...told })['media'] = logged['media'];
  return (out ?? told) as BusEvent;
}

/**
 * The log's `entries` (of `types`, if given) and `h`'s events merged, in time order.
 *
 * - **A fact the log saw edited is the log's:** the log holds more than one event for it (the same
 *   type, chat and message: an inventory's pages turned, a shop's listing), where an export holds the
 *   message's last version alone. So is an ingredient picker's, read once or more: most of what it
 *   names is on its buttons, which an export does not keep.
 * - **A fact both read once is the history's,** read by the parser of the day (one that pairs a
 *   creation with its player, where an older one did not), naming each person as the log does
 *   where the log gives their id (`withPeopleOf`): the live account's directory is the truth of who
 *   sent what.
 * - **The history adds what the log lacks:** within an exported chat's span, a message the log
 *   holds no event of that type for (said while the instance was down, or not read live); and,
 *   outside any span, an event of no exported chat before the log's first event.
 * - **An event of no message** in an exported chat is the export's within its span, the log's
 *   outside it.
 *
 * The history's first at the same time, each in its own order.
 */
export function mergeHistory<E extends Entry>(
  h: History,
  entries: readonly E[],
  types?: readonly string[]
): (E | { entry: BusEvent; at: undefined })[] {
  const covered = (e: { t: number; [k: string]: unknown }): boolean | undefined => {
    const chat = e['chat'];
    if (typeof chat !== 'string' || !Object.hasOwn(h.chats, chat)) return undefined;
    const span = h.chats[chat] as { from: number; until: number };
    return e.t >= span.from && e.t <= span.until;
  };
  const logStart = entries.reduce((a, e) => Math.min(a, e.entry.t), Infinity);
  // The facts the log holds of an exported chat within its span, each with its events.
  const logged = new Map<string, E['entry'][]>();
  for (const e of entries) {
    const key = factKeyOf(e.entry);
    if (key === undefined || covered(e.entry) !== true) continue;
    const list = logged.get(key);
    if (list === undefined) logged.set(key, [e.entry]);
    else list.push(e.entry);
  }
  /** Whether the log's reading of a fact is the fuller: seen edited, or with its buttons. */
  const fuller = (key: string): boolean => {
    const seen = logged.get(key) ?? [];
    return seen.length > 1 || seen[0]?.type === INGREDIENTS_EVENT;
  };
  /** Each fact both read once: the history's, taken. */
  const taken = new Set<string>();
  const fromHistory: { entry: BusEvent; at: undefined }[] = [];
  for (const e of h.events) {
    if (types !== undefined && !types.includes(e.type)) continue;
    const key = factKeyOf(e);
    const once = key === undefined ? undefined : logged.get(key);
    if (key !== undefined && fuller(key)) continue;
    if (key !== undefined && once !== undefined) {
      taken.add(key);
      fromHistory.push({
        entry: withPeopleOf(e as BusEvent, once[0] as E['entry']),
        at: undefined,
      });
    } else if (covered(e) ?? e.t < logStart)
      fromHistory.push({ entry: e as BusEvent, at: undefined });
  }
  const fromLog = entries.flatMap((e): E[] => {
    if (covered(e.entry) !== true) return [e];
    const key = factKeyOf(e.entry);
    // Of no message, or read once by both: the export's, within its span.
    return key === undefined || taken.has(key) ? [] : [e];
  });
  return [...fromHistory, ...fromLog]
    .map((e, i) => ({ e, i }))
    .sort((x, y) => x.e.entry.t - y.e.entry.t || x.i - y.i)
    .map(({ e }) => e);
}

const author = z.object({ player: playerRefSchema.nullable() });
const before = z.looseObject({
  places: z
    .record(
      z.string(),
      z.looseObject({ name: z.string().nullable().optional(), media: z.array(z.unknown()) })
    )
    .optional(),
  bestiary: z
    .record(z.string(), z.looseObject({ name: z.string().optional(), media: z.array(z.unknown()) }))
    .optional(),
  players: z
    .record(
      z.string(),
      z.looseObject({
        picture: z
          .looseObject({ media: z.array(z.unknown()) })
          .nullable()
          .optional(),
      })
    )
    .optional(),
  item_pictures: z
    .record(
      z.string(),
      z.looseObject({
        pictures: z.array(z.looseObject({ player: z.unknown(), media: z.unknown() })),
      })
    )
    .optional(),
  creations: z
    .record(
      z.string(),
      z.looseObject({
        kind: z.string(),
        name: z.string().nullable(),
        text: z.string().nullable(),
        at: z.string(),
        source: z.string().optional(),
        author: author.loose(),
        media: z.array(z.unknown()).optional(),
        content: z.unknown().optional(),
        saved: z.unknown().optional(),
        history: z.array(
          z.looseObject({ before: author.loose(), at: z.string(), reason: z.string() })
        ),
      })
    )
    .optional(),
});

/**
 * The events that give a rebuilt state what the state `was` held that no message tells: its
 * places', its guardians', its players' profile pictures and its items' (#33) (`types.media`), what
 * its items made usable hold (`types.saved`), and each amendment of a creation's author, in order
 * (`types.amend`), each at its own time. None of a state it cannot read.
 */
export function keptAcross(
  was: unknown,
  types: { media: string; amend: string; saved: string }
): { events: BusEvent[]; pictures: number; amended: number } {
  const r = before.safeParse(was);
  if (!r.success) return { events: [], pictures: 0, amended: 0 };
  const events: BusEvent[] = [];
  let pictures = 0;
  const kept = [
    ...Object.entries(r.data.places ?? {}).map(([key, p]) => ['place', key, p] as const),
    // The guardians' (#31, game-bots 0.68.0), by their name.
    ...Object.entries(r.data.bestiary ?? {}).map(([key, g]) => ['guardian', key, g] as const),
    // The players' profile pictures (#31, game-bots 0.69.0), by their key.
    ...Object.entries(r.data.players ?? {}).flatMap(([key, p]) =>
      p.picture === null || p.picture === undefined
        ? []
        : [['player', key, { name: key, media: p.picture.media }] as const]
    ),
    // The stories', by their creation's id, the same in a rebuild (its outcome's message).
    ...Object.entries(r.data.creations ?? {}).flatMap(([key, c]) =>
      c.media === undefined ? [] : [['story', key, { name: key, media: c.media }] as const]
    ),
  ];
  for (const [entity, key, of] of kept)
    for (const m of of.media) {
      const entry = mediaEntrySchema.safeParse(m);
      if (!entry.success) continue;
      pictures += 1;
      const at = Date.parse(entry.data.source.at);
      events.push({
        type: types.media,
        t: Number.isNaN(at) ? 0 : at,
        entity,
        key,
        name: of.name ?? key,
        media: entry.data,
      });
    }
  // The items' pictures (#33, game-bots 0.70.0), by their name, each with who used it or made it.
  for (const [key, { pictures: all }] of Object.entries(r.data.item_pictures ?? {}))
    for (const p of all) {
      const entry = mediaEntrySchema.safeParse(p.media);
      const player = playerRefSchema.nullable().safeParse(p.player ?? null);
      if (!entry.success || !player.success) continue;
      pictures += 1;
      const at = Date.parse(entry.data.source.at);
      // A use's shown through a link preview (#36): its URL, none if not told.
      const url = p['url'];
      events.push({
        type: types.media,
        t: Number.isNaN(at) ? 0 : at,
        entity: 'item',
        key,
        name: key,
        media: entry.data,
        player: player.data,
        owner: false,
        ...(url === null || typeof url === 'string' ? { url } : {}),
      });
    }
  // What the items made usable hold, and its files (src/contents.ts), by their creation's id.
  for (const [creation, c] of Object.entries(r.data.creations ?? {})) {
    const content = contentSchema.safeParse(c.content);
    const saved = savedSchema.safeParse(c.saved);
    if (!content.success) continue;
    events.push({
      type: types.saved,
      t: 0,
      creation,
      content: content.data,
      ...(saved.success ? { saved: saved.data } : {}),
    });
  }
  let amended = 0;
  for (const [id, c] of Object.entries(r.data.creations ?? {})) {
    // Added by an amendment (never seen): added again, by its first author.
    const added = c.source === 'amended';
    if (c.history.length === 0 && !added) continue;
    amended += 1;
    // By its label, which the rebuild keeps: by its id only if it has none.
    const ref =
      c.name !== null
        ? { kind: c.kind, name: c.name }
        : c.text !== null
          ? { kind: c.kind, text: c.text }
          : { id };
    const first = c.history[0]?.before ?? c.author;
    if (added && first.player !== null)
      events.push({
        type: types.amend,
        t: Date.parse(c.at) || 0,
        ...ref,
        player: first.player,
        reason: 'added by an amendment; kept across a rebuild',
        made: c.at,
      });
    for (const [i, step] of c.history.entries()) {
      const to = i + 1 < c.history.length ? (c.history[i + 1] as typeof step).before : c.author;
      if (to.player === null) continue;
      const at = Date.parse(step.at);
      events.push({
        type: types.amend,
        t: Number.isNaN(at) ? 0 : at,
        ...ref,
        player: to.player,
        reason: step.reason,
        made: c.at,
      });
    }
  }
  return { events, pictures, amended };
}
