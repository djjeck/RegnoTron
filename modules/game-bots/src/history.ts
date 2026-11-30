/**
 * The game's history, from exports (#21, docs/game-bots.md §6.5): what `loregame-state` rebuilds
 * itself from, with its own event log, when its store holds one. Pure.
 *
 * - **A history** is every parser event a replay of Telegram Desktop exports gave
 *   (tools/lore-history), with each exported chat's span: its first and last message's times.
 * - **The merge** (`mergeHistory`): per fact (a message's event of a type). One the log saw edited
 *   (more than one event of it) is the log's, the history filling the ids it lacks; one both read
 *   once is the history's, read by the parser of the day, with the live account's people where the
 *   log names them by id. Within an exported chat's span, the history adds the facts of messages the
 *   log holds none of (a gap, the instance down; or one not read live), and the events of no message;
 *   a chat no export holds is the log's alone, and an event of no exported chat the history's only
 *   before the log's first.
 * - **Kept across a rebuild** (`keptAcross`): what no message tells, from the state before it: each
 *   amended author, every amendment again in order (a creation an amendment added, added again by
 *   its first author; by the creation's kind and name, or story text,
 *   so that it finds the same creation under the id the rebuild gives it), and the places'
 *   pictures' entries (the files stay in the store).
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { mediaEntrySchema } from '#src/media.ts';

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

/**
 * The people an event names, by name and id: a player, a gift's receiver, a company's leader; and
 * the field an event logged before ids (#17) named them by (`player`, `to`, `leader`).
 */
const PEOPLE = [
  ['playerName', 'playerId', 'player'],
  ['toName', 'toId', 'to'],
  ['leaderName', 'leaderId', 'leader'],
] as const;

/**
 * A fact's key, the same in the log and a history: its type, its chat and its message (the bot's
 * answer it was read from, else the message itself); none for an event of no message.
 */
const factKeyOf = (e: { type: string; [k: string]: unknown }): string | undefined => {
  const m = e['answer'] ?? e['message'];
  return typeof m === 'string' ? [e.type, String(e['chat']), m].join('\n') : undefined;
};

const lower = (v: unknown): string | undefined =>
  typeof v === 'string' ? v.toLowerCase() : undefined;

/**
 * A logged event with the ids a history's event of the same fact gives each person it names, where
 * the log gives none (an event logged before the parser named people by id, #17) and both name them
 * alike.
 */
function withIdsOf<T extends { [k: string]: unknown }>(logged: T, told: BusEvent): T {
  let out: Record<string, unknown> | undefined;
  for (const [name, id, before] of PEOPLE)
    if (
      typeof logged[id] !== 'string' &&
      typeof told[id] === 'string' &&
      lower(logged[name] ?? logged[before]) !== undefined &&
      lower(logged[name] ?? logged[before]) === lower(told[name])
    )
      (out ??= { ...logged })[id] = told[id];
  return (out ?? logged) as T;
}

/** A history's event naming each person as the logged one of the same fact does, where it gives their id. */
function withPeopleOf(told: BusEvent, logged: { [k: string]: unknown }): BusEvent {
  let out: Record<string, unknown> | undefined;
  for (const [name, id] of PEOPLE)
    if (typeof logged[id] === 'string' && logged[id] !== told[id]) {
      out ??= { ...told };
      out[id] = logged[id];
      out[name] = logged[name];
    }
  return (out ?? told) as BusEvent;
}

/**
 * The log's `entries` (of `types`, if given) and `h`'s events merged, in time order.
 *
 * - **A fact the log saw edited is the log's:** the log holds more than one event for it (the same
 *   type, chat and message: an inventory's pages turned, a shop's listing), where an export holds the
 *   message's last version alone. A history's event of the same fact only gives the logged ones the
 *   ids they lack (`withIdsOf`).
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
  const edited = (key: string): boolean => (logged.get(key)?.length ?? 0) > 1;
  /** Each fact the log saw edited: the history's event of it, for its ids. */
  const told = new Map<string, BusEvent>();
  /** Each fact both read once: the history's, taken. */
  const taken = new Set<string>();
  const fromHistory: { entry: BusEvent; at: undefined }[] = [];
  for (const e of h.events) {
    if (types !== undefined && !types.includes(e.type)) continue;
    const key = factKeyOf(e);
    const once = key === undefined ? undefined : logged.get(key);
    if (key !== undefined && edited(key)) told.set(key, e as BusEvent);
    else if (key !== undefined && once !== undefined) {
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
    if (key === undefined || taken.has(key)) return [];
    const t = told.get(key);
    return [t === undefined ? e : { ...e, entry: withIdsOf(e.entry, t) }];
  });
  return [...fromHistory, ...fromLog]
    .map((e, i) => ({ e, i }))
    .sort((x, y) => x.e.entry.t - y.e.entry.t || x.i - y.i)
    .map(({ e }) => e);
}

const author = z.object({ id: z.string().nullable(), name: z.string().nullable() });
const before = z.looseObject({
  places: z
    .record(
      z.string(),
      z.looseObject({ name: z.string().nullable().optional(), media: z.array(z.unknown()) })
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
        history: z.array(
          z.looseObject({ before: author.loose(), at: z.string(), reason: z.string() })
        ),
      })
    )
    .optional(),
});

/**
 * The events that give a rebuilt state what the state `was` held that no message tells: its
 * places' pictures (`media`, `type`), and each amendment of a creation's author, in order
 * (`amend`, `type`), each at its own time. None of a state it cannot read.
 */
export function keptAcross(
  was: unknown,
  types: { media: string; amend: string }
): { events: BusEvent[]; pictures: number; amended: number } {
  const r = before.safeParse(was);
  if (!r.success) return { events: [], pictures: 0, amended: 0 };
  const events: BusEvent[] = [];
  let pictures = 0;
  for (const [key, place] of Object.entries(r.data.places ?? {}))
    for (const m of place.media) {
      const entry = mediaEntrySchema.safeParse(m);
      if (!entry.success) continue;
      pictures += 1;
      const at = Date.parse(entry.data.source.at);
      events.push({
        type: types.media,
        t: Number.isNaN(at) ? 0 : at,
        entity: 'place',
        key,
        name: place.name ?? key,
        media: entry.data,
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
    if (added && first.id !== null)
      events.push({
        type: types.amend,
        t: Date.parse(c.at) || 0,
        ...ref,
        playerId: first.id,
        ...(first.name === null ? {} : { playerName: first.name }),
        reason: 'added by an amendment; kept across a rebuild',
        made: c.at,
      });
    for (const [i, step] of c.history.entries()) {
      const to = i + 1 < c.history.length ? (c.history[i + 1] as typeof step).before : c.author;
      if (to.id === null) continue;
      const at = Date.parse(step.at);
      events.push({
        type: types.amend,
        t: Number.isNaN(at) ? 0 : at,
        ...ref,
        playerId: to.id,
        ...(to.name === null ? {} : { playerName: to.name }),
        reason: step.reason,
        made: c.at,
      });
    }
  }
  return { events, pictures, amended };
}
