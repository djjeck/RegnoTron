/**
 * Shorthand for the reducer's tests: an event written with each person as a plain string (`player:
 * 'alice'`, `to: 'bob'`, a company's `leader` and members' `player`) is the event the parser
 * publishes, each of them by username alone (src/player-ref.ts); a string of digits is an id. One
 * written by both (`playerName` and `playerId`, `toName` and `toId`) is by its id alone, else its
 * username. The fixtures stay short; the reducer is handed the form the parser publishes.
 */
import { type BusEvent } from '@megabottron1999/core';
import {
  announce as announceState,
  type LoreState,
  reduce as reduceState,
} from '#src/loregame-state.ts';
import { type PlayerRef, refOfKey } from '#src/player-ref.ts';

/** A person written as a string, by reference; anything else as it is. */
const refOf = (v: unknown): unknown => (typeof v === 'string' && v !== '' ? refOfKey(v) : v);

/** `e` with each person written as a string named by reference. */
export function asRefs(e: BusEvent): BusEvent {
  const out: Record<string, unknown> = { ...e };
  if (e.type === 'loregame.renamed' || e.type === 'loregame.identified') return e;
  for (const field of ['player', 'to', 'leader'])
    if (Object.hasOwn(e, field))
      out[field] = e[field] === '' ? null : (refOf(e[field]) as PlayerRef | null);
  // Written by both, an id and a username: by the id alone where given, else the username.
  for (const [field, name, id] of [
    ['player', 'playerName', 'playerId'],
    ['to', 'toName', 'toId'],
  ] as const) {
    if (!Object.hasOwn(e, name) && !Object.hasOwn(e, id)) continue;
    const given = typeof e[id] === 'string' ? e[id] : e[name];
    out[field] = refOf(given) ?? null;
    if (given === '') out[field] = null;
    delete out[name];
    delete out[id];
  }
  if (Array.isArray(e['members']))
    out['members'] = (e['members'] as Record<string, unknown>[]).map((m) => ({
      ...m,
      player: refOf(m['player']),
    }));
  return out as BusEvent;
}

/** The reducer, handed `e` with each person by reference (`asRefs`). */
export const reduce = (s: LoreState, e: BusEvent): LoreState => reduceState(s, asRefs(e));

/** What the state announces, `e` with each person by reference (`asRefs`). */
export const announce = (before: LoreState, after: LoreState, e: BusEvent) =>
  announceState(before, after, asRefs(e));
