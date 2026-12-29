/**
 * How far a player can move at @LoreGameBot now, as the state knows them (docs/game-bots.md §5.9,
 * §6): the walk of `src/walk.ts`, which owns the game's rules of moving, over the state's places,
 * guardians made and recipes, and the player's level, place and inventory. Pure.
 *
 * - **Their ladder** is their faction's (`Bene` → `B`, `Male` → `M`, `Neutrale` → `N`), from their
 *   profile's `alignment`; **where they are** is their `location`; their inventory is the state's
 *   (whole once listed so).
 * - **The recipes** it may craft are the state's own (`recipesOf`) whose item given and
 *   ingredients' counts are known; a consumer that knows more walks `src/walk.ts` with its own.
 */
import {
  inventoryOfPlayer,
  keyOfQuery,
  type LoreState,
  ownerKey,
  placesOf,
  recipesOf,
  statOf,
} from '#src/loregame-state.ts';
import { type PlayerRef, refOfKey } from '#src/player-ref.ts';
import {
  ladderOfAlignment,
  recipesForWalk,
  type WalkDown,
  walkDown,
  type WalkUnknown,
  type WalkUp,
  walkUp,
} from '#src/walk.ts';

/** Why a reach could not be told to its end. */
export type ReachUnknown = 'player' | 'alignment' | WalkUnknown;

/** How far a player can move now: up their ladder (its fields), and down it and back. */
export interface Reach extends Omit<WalkUp, 'unknown'> {
  /** Whom it is of, by reference (src/player-ref.ts); none if the owner is not known. */
  player: PlayerRef | null;
  /** Their faction's ladder (`B`, `M`, `N`); none if their alignment is not known. */
  ladder: string | null;
  /** Where they are; none if not known. */
  from: string | null;
  /** Their profile's level; none if not known (no step's level is checked then). */
  level: number | null;
  /** Why the walk up stopped short of telling; none when it is told. */
  unknown: ReachUnknown | null;
  /** How deep down their own ladder they can go and come back; none without ladder and place. */
  down: WalkDown | null;
}

/** How far `player` (the owner unless named) can move now, as the state knows them. */
export function reachOf(s: LoreState, player?: string): Reach {
  const name = player ?? ownerKey(s);
  const stat = (path: string) => (name === null ? null : statOf(s, path, name));
  const ladder = ladderOfAlignment(stat('alignment')?.value);
  const here = stat('location')?.value as { code?: unknown } | null | undefined;
  const from = typeof here?.code === 'string' ? here.code : null;
  const lv = stat('level')?.value;
  const level = typeof lv === 'number' ? lv : null;
  const reach: Reach = {
    player: name === null ? null : refOfKey(keyOfQuery(s, name) ?? name),
    ladder,
    from,
    level,
    path: [],
    steps: [],
    reached: null,
    next: null,
    top: false,
    unknown: null,
    unsure: [],
    crafted: [],
    down: null,
  };
  if (name === null) return { ...reach, unknown: 'player' };
  if (ladder === null) return { ...reach, unknown: 'alignment' };
  if (from === null) return { ...reach, unknown: 'location' };
  const inv = inventoryOfPlayer(s, name);
  const world = {
    places: placesOf(s),
    guardians: s.guardians,
    recipes: recipesForWalk(recipesOf(s, undefined)),
  };
  const walker = {
    ladder,
    at: from,
    level,
    items: inv?.items ?? {},
    whole: inv !== null && inv.listed !== null,
  };
  const up = walkUp(world, walker);
  const down = walkDown(world, walker);
  if (up.unknown === 'location') return { ...reach, unknown: 'location' };
  return { ...reach, ...up, down };
}
