/**
 * The game's rules of moving at @LoreGameBot, as a walk over a player's own copy of their inventory
 * (docs/game-bots.md §5.9, §5.14, §6): up their ladder as far as they can, and down it and back.
 * Pure, and the state's alone in nothing: it takes the places, the guardians made, the recipes and
 * the player as plain data, the shapes the state's queries answer, so a consumer that knows more
 * recipes than the state passes its own. `src/reach.ts` walks it with the state's.
 *
 * - **Each place entered takes its items**, one each, whichever way one comes, up or down, again
 *   when entered again [M]: each from what the walk has left of the copy.
 * - **Its level:** a player whose profile level is below a place's cannot enter it, either way
 *   [owner]. A place whose level was never told asks its step's, as every place told does [M]; the
 *   player's level unknown, it is not checked (where they stand already bounds it).
 * - **A guardian asked** is one made at that place by anyone, not consumed; a neutral place asks
 *   none of a faction's player [M]. One not known made or not stops the walk (`guardian`).
 * - **An item not held may be crafted** from a recipe that gives it: its ingredients, each as many
 *   as it takes, drawn from the same copy, each held or crafted in turn, through chains of recipes;
 *   a recipe whose item is already being crafted down the chain is not tried again. A craft gives
 *   one of its item, and costs nothing else (§5.14). Held items go first, then the recipes in the
 *   order given, the first that can be made; nothing is searched beyond that.
 * - **Each item a step takes is classified:** held per an exact count, held per a count that is a
 *   floor only, craftable (from what is held), or missing; and **sure** or not: a count that is a
 *   floor, or an inventory not listed whole that names none of an item, can say neither that they
 *   hold it nor that they lack it. **A craftable one tells its craft** (`WalkCraft`): the recipe
 *   made and each ingredient as the walk drew it from the copy, held or crafted in turn, units drawn
 *   alike counted together.
 * - **Up:** from where they are, off their ladder first back to it (the neutral ladder: the
 *   shortest way through the exits told and the ladders' steps), then up a step at a time; it
 *   stops at the first step they cannot enter, at the top as far as the places are known, or on
 *   something unknown. It tells what each step it entered took (`steps`), as drawn from the copy
 *   there. **Down and back:** on their own ladder alone, the deepest step D below
 *   theirs, S, that they can walk down to (S-1, …, D) and back up from (D+1, …, S, S entered
 *   again), each depth walked from the whole copy; it stops at the first depth that fails.
 */
import { ladderOf } from '#src/places.ts';
import { type TripItem } from '#src/trips.ts';

/** A place, as the state's `places` keeps it: what entering it asks, and where one can go. */
export interface WalkPlace {
  name: string;
  /** The level it asks; none if never told (its step's, then). */
  level: number | null;
  items: readonly TripItem[];
  /** The places a guardian must have been made at. */
  guardians: readonly string[];
  exits: readonly { code: string }[];
  /** When its requirements were last told; none if never (entering it is unknown). */
  requirements_as_of: string | null;
}

/** A recipe the walk may craft: the item it gives, and the items it takes, each as many. */
export interface WalkRecipe {
  name: string;
  made: string;
  ingredients: readonly { item: string; qty: number }[];
}

/** What the walk knows of the game. */
export interface WalkWorld {
  /** By code (the state's `places`). */
  places: Readonly<Record<string, WalkPlace>>;
  /** By the code of a place a guardian is asked from, whether one was made there (`guardians`). */
  guardians: Readonly<Record<string, boolean>>;
  /** Tried in order, for an item they do not hold. */
  recipes: readonly WalkRecipe[];
}

/** A count held: exact, or a floor only. */
export interface WalkHolding {
  qty: number;
  exact: boolean;
}

/** Who walks. */
export interface Walker {
  /** Their faction's ladder: `B`, `M`, `N` (`ladderOfAlignment`). */
  ladder: string;
  /** Where they are, a place's code. */
  at: string;
  /** Their profile's level; none if not known (no level is checked then). */
  level: number | null;
  /** Their inventory, by item. */
  items: Readonly<Record<string, WalkHolding>>;
  /** It was listed whole: an item it does not name, they hold none of. */
  whole: boolean;
}

/** How an item a step takes would be had there. */
export type WalkHeld = 'held-exact' | 'held-floor' | 'craftable' | 'missing';

/** An ingredient a craft used, as the walk drew it: held, or crafted in turn; how many alike. */
export interface WalkUse {
  item: string;
  held: Exclude<WalkHeld, 'missing'>;
  /** As a need's: on exact counts alone. */
  sure: boolean;
  qty: number;
  /** Its own craft, when crafted; none if held. */
  craft: WalkCraft | null;
}

/** A craft the walk made: the recipe, and each ingredient it used, in the recipe's order. */
export interface WalkCraft {
  recipe: string;
  uses: WalkUse[];
}

/** An item a step takes, and how they would have it there. */
export interface WalkNeed extends TripItem {
  held: WalkHeld;
  /**
   * The verdict rests on exact counts alone: held exactly, crafted from exact counts only, or
   * missing for sure. Never for `held-floor`.
   */
  sure: boolean;
  /** The recipes made for it, in the order made (an ingredient's first); none unless craftable. */
  crafts: string[];
  /** Its craft, as the walk made it; none unless craftable. */
  craft: WalkCraft | null;
}

/** Why a walk could not be told to its end. */
export type WalkUnknown = 'location' | 'off ladder' | 'way back' | 'requirements' | 'guardian';

/** A step the walk could not enter: what it asks, and how they would stand. */
export interface WalkStop {
  code: string;
  name: string | null;
  /** The level it asks: as told, else its step's (`level_told` false). */
  level: number;
  level_told: boolean;
  /** Their level is enough; none if theirs is unknown, or the step's requirements are. */
  level_ok: boolean | null;
  /** Each item it takes, classified as the walk would find it there; none if never told. */
  needs: WalkNeed[];
  /** Of those, the missing ones. */
  lacking: TripItem[];
  /** Of the missing, those not missing for sure. */
  unsure: TripItem[];
  /** The guardians it asks that are known not made. */
  guardians: string[];
  /** They surely cannot enter it: a level too low, a guardian not made, or an item surely missing. */
  sure: boolean;
}

/** What the walk took on its way, beyond the places it entered. */
interface Taken {
  /** The items it took that it is not sure they have: held per a floor, or crafted from one. */
  unsure: TripItem[];
  /** The recipes it made, in order. */
  crafted: string[];
}

/** A step the walk entered: what it asked, and how each item it took was had there. */
export interface WalkEntered {
  code: string;
  name: string;
  /** The level it asks: as told, else its step's (`level_told` false). */
  level: number;
  level_told: boolean;
  /** Their level is enough; none if theirs is unknown. */
  level_ok: boolean | null;
  /** The guardians it asked, each made, as entering it took. */
  guardians: string[];
  /** Each item it took, classified as the walk had it there. */
  needs: WalkNeed[];
}

/** How far up their ladder a player can climb now. */
export interface WalkUp extends Taken {
  /** The places it enters, in order: the way back to their ladder, then up it. */
  path: string[];
  /** What each of them took, in the same order. */
  steps: WalkEntered[];
  /** K: the highest step of their ladder they can be at; none if they cannot get back to it. */
  reached: { code: string; step: number } | null;
  /** K + 1, where it stopped, if a place is known there (or the step back it stopped at). */
  next: WalkStop | null;
  /** Their ladder has no place above K that is known. */
  top: boolean;
  /** Why it stopped short of telling; none when it is told. */
  unknown: WalkUnknown | null;
}

/** How deep down their ladder a player can go and come back. */
export interface WalkDown extends Taken {
  /** D: the deepest step they can walk down to and back; none if not even the one below theirs. */
  deepest: { code: string; step: number } | null;
  /** The places D's walk enters, in order: down, then back up to theirs. */
  path: string[];
  /** D - 1 (the step below theirs if no D), the depth that fails: where its walk stopped. */
  next: (WalkStop & { depth: number }) | null;
  /** No place below D is known (D is the ladder's first step). */
  bottom: boolean;
  /** Why it stopped short of telling; none when it is told. */
  unknown: WalkUnknown | null;
}

/** The ladder of each faction, as the profile names it. */
const LADDERS: Readonly<Record<string, string>> = { Bene: 'B', Male: 'M', Neutrale: 'N' };

/** A faction's ladder, from a profile's `alignment`; none for any other. */
export function ladderOfAlignment(alignment: unknown): string | null {
  return typeof alignment === 'string' && Object.hasOwn(LADDERS, alignment)
    ? (LADDERS[alignment] as string)
    : null;
}

/**
 * The recipes of the state's `recipes()` the walk can craft: those whose item given is known, and
 * how many of each ingredient they take; in the state's order.
 */
export function recipesForWalk(
  recipes: Readonly<
    Record<
      string,
      {
        made: { item: string } | null;
        ingredients: readonly { item: string; qty: number | null }[];
      }
    >
  >
): WalkRecipe[] {
  const out: WalkRecipe[] = [];
  for (const [name, r] of Object.entries(recipes)) {
    const ingredients = r.ingredients;
    if (r.made === null || ingredients.length === 0) continue;
    if (!ingredients.every((i): i is { item: string; qty: number } => i.qty !== null)) continue;
    out.push({
      name,
      made: r.made.item,
      ingredients: ingredients.map((i) => ({ item: i.item, qty: i.qty })),
    });
  }
  return out;
}

/** The walk's copy of an inventory: what is left of each item, by name. */
type Copy = Map<string, WalkHolding>;

/** An item had (how, and the recipes made for it), or not; and whether that is sure. */
type Got =
  | {
      ok: true;
      held: Exclude<WalkHeld, 'missing'>;
      sure: boolean;
      crafts: string[];
      craft: WalkCraft | null;
    }
  | { ok: false; sure: boolean };

/** The walk over one world, for one walker. */
class Walk {
  readonly world: WalkWorld;
  readonly walker: Walker;
  readonly byMade = new Map<string, WalkRecipe[]>();

  constructor(world: WalkWorld, walker: Walker) {
    this.world = world;
    this.walker = walker;
    for (const r of world.recipes) {
      const all = this.byMade.get(r.made) ?? [];
      all.push(r);
      this.byMade.set(r.made, all);
    }
  }

  /** A fresh copy of their inventory. */
  copy(): Copy {
    return new Map(
      Object.entries(this.walker.items).map(([n, h]) => [n, { qty: h.qty, exact: h.exact }])
    );
  }

  /** One `item`, from `left` (changed only if had): held, else crafted, `chain` being crafted. */
  get(item: string, left: Copy, chain: ReadonlySet<string>): Got {
    const h = left.get(item);
    if (h !== undefined && h.qty >= 1) {
      left.set(item, { ...h, qty: h.qty - 1 });
      return h.exact
        ? { ok: true, held: 'held-exact', sure: true, crafts: [], craft: null }
        : { ok: true, held: 'held-floor', sure: false, crafts: [], craft: null };
    }
    // Sure they lack it: a count held exactly, or a whole listing that named none of it.
    let sure = h === undefined ? this.walker.whole : h.exact;
    if (chain.has(item)) return { ok: false, sure };
    const deeper = new Set(chain).add(item);
    for (const r of this.byMade.get(item) ?? []) {
      const trial = new Map(left);
      const crafts: string[] = [];
      const uses: WalkUse[] = [];
      let exact = true;
      let made = true;
      for (const ing of r.ingredients) {
        for (let n = 0; n < ing.qty; n += 1) {
          const got = this.get(ing.item, trial, deeper);
          if (!got.ok) {
            made = false;
            sure &&= got.sure;
            break;
          }
          exact &&= got.sure;
          crafts.push(...got.crafts);
          // Units drawn alike (held the same way, none crafted) are counted together.
          const last = uses.at(-1);
          if (
            last !== undefined &&
            last.item === ing.item &&
            last.held === got.held &&
            last.sure === got.sure &&
            last.craft === null &&
            got.craft === null
          )
            last.qty += 1;
          else
            uses.push({ item: ing.item, held: got.held, sure: got.sure, qty: 1, craft: got.craft });
        }
        if (!made) break;
      }
      if (!made) continue;
      for (const [n, k] of trial) left.set(n, k);
      return {
        ok: true,
        held: 'craftable',
        sure: exact,
        crafts: [...crafts, r.name],
        craft: { recipe: r.name, uses },
      };
    }
    return { ok: false, sure };
  }

  /** The place at `code`, if known. */
  place(code: string): WalkPlace | undefined {
    return Object.hasOwn(this.world.places, code) ? this.world.places[code] : undefined;
  }

  /** Enters `code` from what is `left` (taken from only if it can), adding to `taken`. */
  enter(
    code: string,
    left: Copy,
    taken: Taken,
    entered?: WalkEntered[]
  ): { stop: WalkStop; unknown: WalkUnknown | null } | null {
    const place = this.place(code);
    const step = ladderOf(code)?.step as number;
    if (place === undefined || place.requirements_as_of === null) {
      return {
        unknown: 'requirements',
        stop: {
          code,
          name: place?.name ?? null,
          level: step,
          level_told: false,
          level_ok: null,
          needs: [],
          lacking: [],
          unsure: [],
          guardians: [],
          sure: false,
        },
      };
    }
    const asks = place.level ?? step;
    const level = this.walker.level;
    const level_ok = level === null ? null : level >= asks;
    // A neutral place asks no guardian of a faction's player [M].
    const asked =
      ladderOf(code)?.ladder === 'N' && this.walker.ladder !== 'N' ? [] : place.guardians;
    const made = asked.map((g) => {
      const m = Object.hasOwn(this.world.guardians, g) ? this.world.guardians[g] : undefined;
      return [g, m ?? null] as const;
    });
    const after = new Map(left);
    const needs: WalkNeed[] = [];
    for (const item of place.items) {
      const got = this.get(item.item, after, new Set());
      needs.push({
        ...item,
        held: got.ok ? got.held : 'missing',
        sure: got.sure,
        crafts: got.ok ? got.crafts : [],
        craft: got.ok ? got.craft : null,
      });
    }
    const missing = needs.filter((n) => n.held === 'missing');
    const guardians = made.filter(([, m]) => m === false).map(([g]) => g);
    const stop = (unknown: WalkUnknown | null) => ({
      unknown,
      stop: {
        code,
        name: place.name,
        level: asks,
        level_told: place.level !== null,
        level_ok,
        needs,
        lacking: missing.map(itemOf),
        unsure: missing.filter((n) => !n.sure).map(itemOf),
        guardians,
        sure: level_ok === false || guardians.length > 0 || missing.some((n) => n.sure),
      },
    });
    if (level_ok === false || missing.length > 0 || guardians.length > 0) return stop(null);
    if (made.some(([, m]) => m === null)) return stop('guardian');
    for (const [n, h] of after) left.set(n, h);
    taken.unsure.push(...needs.filter((n) => !n.sure).map(itemOf));
    taken.crafted.push(...needs.flatMap((n) => n.crafts));
    entered?.push({
      code,
      name: place.name,
      level: asks,
      level_told: place.level !== null,
      level_ok,
      guardians: [...asked],
      needs,
    });
    return null;
  }
}

/** An item as a step lists it, without how it would be had. */
function itemOf(n: WalkNeed): TripItem {
  return { item: n.item, rarity: n.rarity, tags: n.tags, level: n.level };
}

/**
 * The shortest way from `from` (off the ladder `own`) to a place of it, through the exits told and
 * each ladder's next and previous steps, its places all known; none if there is none.
 */
function wayBack(
  places: Readonly<Record<string, WalkPlace>>,
  from: string,
  own: string
): string[] | undefined {
  const back = new Map<string, string>([[from, '']]);
  const queue = [from];
  while (queue.length > 0) {
    const at = queue.shift() as string;
    const told = Object.hasOwn(places, at) ? (places[at]?.exits ?? []).map((x) => x.code) : [];
    const step = ladderOf(at);
    const near =
      step === undefined ? [] : [step.step - 1, step.step + 1].map((n) => `${step.ladder}${n}`);
    for (const next of [...told, ...near]) {
      if (back.has(next) || !Object.hasOwn(places, next)) continue;
      back.set(next, at);
      if (ladderOf(next)?.ladder === own) {
        const way = [next];
        for (let c = at; c !== from; c = back.get(c) as string) way.unshift(c);
        return way;
      }
      queue.push(next);
    }
  }
  return undefined;
}

/** How far up their ladder `walker` can climb now. */
export function walkUp(world: WalkWorld, walker: Walker): WalkUp {
  const up: WalkUp = {
    path: [],
    steps: [],
    reached: null,
    next: null,
    top: false,
    unknown: null,
    unsure: [],
    crafted: [],
  };
  const at = ladderOf(walker.at);
  if (at === undefined) return { ...up, unknown: 'location' };
  const walk = new Walk(world, walker);
  const left = walk.copy();
  const enter = (code: string): boolean => {
    const end = walk.enter(code, left, up, up.steps);
    if (end === null) {
      up.path.push(code);
      return true;
    }
    up.next = end.stop;
    up.unknown = end.unknown;
    return false;
  };
  let step = at.step;
  if (at.ladder !== walker.ladder) {
    const way = wayBack(world.places, walker.at, walker.ladder);
    if (way === undefined) return { ...up, unknown: 'way back' };
    for (const code of way) if (!enter(code)) return up;
    step = ladderOf(way[way.length - 1] as string)?.step as number;
  }
  up.reached = { code: `${walker.ladder}${step}`, step };
  for (;;) {
    const code = `${walker.ladder}${step + 1}`;
    if (walk.place(code) === undefined) return { ...up, top: true };
    if (!enter(code)) return up;
    step += 1;
    up.reached = { code, step };
  }
}

/** How deep down their own ladder `walker` can go now and come back to where they are. */
export function walkDown(world: WalkWorld, walker: Walker): WalkDown {
  const down: WalkDown = {
    deepest: null,
    path: [],
    next: null,
    bottom: false,
    unknown: null,
    unsure: [],
    crafted: [],
  };
  const at = ladderOf(walker.at);
  if (at === undefined) return { ...down, unknown: 'location' };
  if (at.ladder !== walker.ladder) return { ...down, unknown: 'off ladder' };
  const walk = new Walk(world, walker);
  const code = (n: number) => `${walker.ladder}${n}`;
  for (let depth = at.step - 1; ; depth -= 1) {
    if (depth < 1 || walk.place(code(depth)) === undefined) return { ...down, bottom: true };
    const steps: number[] = [];
    for (let n = at.step - 1; n >= depth; n -= 1) steps.push(n);
    for (let n = depth + 1; n <= at.step; n += 1) steps.push(n);
    const left = walk.copy();
    const taken: Taken = { unsure: [], crafted: [] };
    for (const n of steps) {
      const end = walk.enter(code(n), left, taken);
      if (end !== null) return { ...down, next: { ...end.stop, depth }, unknown: end.unknown };
    }
    down.deepest = { code: code(depth), step: depth };
    down.path = steps.map(code);
    down.unsure = taken.unsure;
    down.crafted = taken.crafted;
  }
}
