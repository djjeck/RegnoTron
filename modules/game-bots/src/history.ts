/**
 * The game's history, from exports (#21, docs/game-bots.md §6.5): what `loregame-state` rebuilds
 * itself from, with its own event log, when its store holds one. Pure.
 *
 * - **A history** is every parser event a replay of Telegram Desktop exports gave
 *   (tools/lore-history), with each exported chat's span: its first and last message's times.
 * - **The merge** (`mergeHistory`): a chat an export holds is the export's within its span, the
 *   log's outside it; a chat no export holds is the log's alone. So a gap in the log (the instance
 *   down) that an export covers is filled, and a message both hold counts once. An event of no chat
 *   (a rename, the bot's health) is the history's only before the log's first event: the log's
 *   after. In time order, the history's first at the same time.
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

/** The people an event names, by name and id: a player, a gift's receiver, a company's leader. */
const PEOPLE = [
  ['playerName', 'playerId'],
  ['toName', 'toId'],
  ['leaderName', 'leaderId'],
] as const;

/** An event's message, the same in the log and a history: its type, chat, message and time. */
const messageKeyOf = (e: { type: string; t: number; [k: string]: unknown }): string | undefined => {
  const m = e['answer'] ?? e['message'];
  return typeof m === 'string'
    ? `${e.type}
${String(e['chat'])}
${m}
${e.t}`
    : undefined;
};

/**
 * The log's `entries` (of `types`, if given) and `h`'s events merged, in time order: each chat the
 * history's within its span, the log's outside it; an event of no chat the history's before the
 * log's first event. **The live account's people win:** a history's event the log holds too (the
 * same type, chat, message and time) names each person as the log does where the log gives their id,
 * the live account's directory being the truth of who sent what; the rest of it is the history's,
 * read by the parser of the day.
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
  const fromLog = entries.filter((e) => covered(e.entry) !== true);
  const live = new Map<string, E['entry']>();
  for (const e of entries) {
    const key = messageKeyOf(e.entry);
    if (key !== undefined && covered(e.entry) === true) live.set(key, e.entry);
  }
  const withLive = (e: BusEvent): BusEvent => {
    const key = messageKeyOf(e);
    const l = key === undefined ? undefined : live.get(key);
    if (l === undefined) return e;
    const out: Record<string, unknown> = { ...e };
    for (const [name, id] of PEOPLE)
      if (typeof l[id] === 'string') {
        out[id] = l[id];
        out[name] = l[name];
      }
    return out as BusEvent;
  };
  const fromHistory = h.events
    .filter((e) => types === undefined || types.includes(e.type))
    .filter((e) => covered(e) ?? e.t < logStart)
    .map((e) => ({ entry: withLive(e as BusEvent), at: undefined }));
  // Stable: the history's first at the same time, each in its own order.
  return [...fromHistory, ...fromLog]
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.entry.t - b.e.entry.t || a.i - b.i)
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
