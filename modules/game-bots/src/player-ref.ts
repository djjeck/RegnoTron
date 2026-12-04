/**
 * A player reference (docs/game-bots.md §6.3, game-bots 0.67.0): how every event the module
 * publishes and every state it keeps names a person. Pure.
 *
 * - **By their stable Telegram id alone** (`{ id }`), whenever it is known: a username may change,
 *   or pass to another, so it is never stored beside an id. Whoever shows a player looks their
 *   username up at display time, in the shell's people directory (`ctx.people.person(id)`).
 * - **By their username alone** (`{ username }`) only while no id can be resolved: a player the
 *   bot's text names (a gift's receiver, a profile, a company's page) whom no connector has seen.
 *   The state swaps it for the id once the people directory knows it (`loregame.identified`).
 * - **Never both, never neither:** the schema and the type refuse a record carrying both fields,
 *   or none.
 *
 * Two events pair an id with a username, as what they tell, not as a reference: `loregame.renamed`
 * (a person seen under a new username) and the state's own `loregame.identified` (a username kept
 * alone, now known to be an id's).
 */
import { z } from 'zod';

/** A player by their stable id alone, or by their username alone; never both. */
export type PlayerRef = { id: string; username?: never } | { username: string; id?: never };

export const playerRefSchema: z.ZodType<PlayerRef> = z
  .union([
    z.strictObject({ id: z.string().min(1).describe('Their stable Telegram id') }),
    z.strictObject({
      username: z
        .string()
        .min(1)
        .describe('Their username, while no id is known (none of the connectors has seen them)'),
    }),
  ])
  .describe('A player: by their stable id, or by their username while no id is known; never both');

/**
 * Whether a key is a stable id (D167): digits, a chat's with a leading `-`. A Telegram username
 * never starts with one, so a key that is not an id is a username (#17).
 */
export const isId = (key: string): boolean => /^-?\d+$/u.test(key);

/** The reference a state's key (an id, or a username) stands for. */
export const refOfKey = (key: string): PlayerRef => (isId(key) ? { id: key } : { username: key });

/** The key a reference is kept by: its id, or its username. */
export const keyOfRef = (r: PlayerRef): string => (r.id === undefined ? r.username : r.id);

/** Whether `r` is a username of `username`, in any case. */
export const isUsername = (r: PlayerRef | null, username: string): boolean =>
  r?.username !== undefined && r.username.toLowerCase() === username.toLowerCase();
