/**
 * @LoreGameBot's recipes (docs/game-bots.md §5.14), as the `loregame` parser reads them. Pure.
 *
 * Each answer names its player ("@<username>, …"), replying to nothing [M: none of the exports'
 * does]:
 *
 * - **`/ricetta`**, the recipes a player can make: "@<p>, ecco le ricette a tua disposizione:", then
 *   "- <name> [L<n>] [manca <n>]" a line, `[manca <n>]` the lines its answer lists as lacking [M: 34
 *   of 34], or `[*]`, one they have made already [M], listed after the others; or "Nessuna ricetta
 *   creata finora.". It ends in "Scrivi /ricetta <nome ricetta> per …". Every player is listed
 *   every recipe of the game's [M].
 * - **`/ricetta <name>`** (any part of a name), a recipe lacking something: "@<p>, per fare la
 *   ricetta <name> ti mancano:", the items lacking ("- <item> [<rarity>][ [<tag>]…] x<n>"), then,
 *   if any is held, "Mentre hai già:" and the items held, each with the player's whole count. An
 *   item is never both [M]. "Ricetta non trovata!" when no recipe has that name.
 * - **A recipe made** (`/ricetta <name>`, nothing lacking): "@<p>, prendi in mano:", the items it
 *   takes, each with its count; a story ("e …"); "Ottieni: <item> [<rarity>]!". It costs nothing
 *   and names no recipe [M: 7 of 7]. A recipe being made (`/generaricetta`) is previewed the same
 *   way, but after the command repeated and with "Ottieni: 1x …" and "Costo: <n>₭": not read.
 *
 * An item's name may run over several lines (players write them): it ends at the line that ends
 * in its rarity, tags and count, as in an inventory (`listedOf`).
 */
import { type Listed, listedOf } from '#src/inventory.ts';
import { compare } from '#src/order.ts';

/** A recipe as a player's list names it. */
export interface RecipeListed {
  name: string;
  /** Its level, `[L<n>]`. */
  level: number;
  /** How many items they lack for it (`[manca <n>]`); none for `[*]`. */
  lacking: number | null;
  /** `[*]`: one they have made already [M], listed last, in place of `[manca <n>]`. */
  starred: boolean;
}

/** A player's recipes, as `/ricetta` lists them. */
export interface RecipeList {
  player: string;
  recipes: RecipeListed[];
}

/** A recipe's needs, as `/ricetta <name>` tells them. */
export interface RecipeNeeds {
  player: string;
  name: string;
  /** What they lack, each by how many. */
  lacking: Listed[];
  /** What they hold of what it takes, each their whole count. */
  held: Listed[];
}

/** A recipe made: whose, what it took, what it gave, and its story. */
export interface RecipeMade {
  player: string;
  used: Listed[];
  made: Listed;
  /** The bot's story of it, between what it took and what it gave (`e …`), as written; none if none. */
  story: string | null;
}

const LIST = /^@(\w+), ecco le ricette a tua disposizione:$/u;
const LISTED = /^- (.+) \[L(\d+)\] \[(?:manca (\d+)|(\*))\]$/u;
const NEEDS = /^@(\w+), per fare la ricetta (.+) ti mancan?[oa]:$/u;
const MADE = /^@(\w+), prendi in mano:$/u;
const GOT = /^Ottieni: (?:(\d+)x )?(.+)!$/su;

/** "- <item>" lines, an item to the line that ends in its count; none if one is not whole. */
function itemsOf(lines: readonly string[]): Listed[] | undefined {
  const items: Listed[] = [];
  let name: string[] | undefined;
  for (const l of lines) {
    if (name === undefined) {
      if (!l.startsWith('- ')) return undefined;
      name = [l.slice(2)];
    } else name.push(l);
    const item = listedOf(name);
    if (item === undefined) continue;
    items.push(item);
    name = undefined;
  }
  return name === undefined ? items : undefined;
}

/** The list `raw` is, if one: its player and every recipe, every line read. */
export function parseRecipes(raw: string): RecipeList | undefined {
  const lines = raw.normalize('NFC').trim().split('\n');
  const head = LIST.exec(lines[0] as string);
  if (head === null) return undefined;
  const recipes: RecipeListed[] = [];
  for (const l of lines.slice(1)) {
    if (l === '' || l === 'Nessuna ricetta creata finora.' || l.startsWith('Scrivi /ricetta'))
      continue;
    const m = LISTED.exec(l);
    if (m === null) return undefined;
    recipes.push({
      name: m[1] as string,
      level: Number(m[2]),
      lacking: m[3] === undefined ? null : Number(m[3]),
      starred: m[4] !== undefined,
    });
  }
  return { player: head[1] as string, recipes };
}

/** The needs `raw` tells, if a recipe's: what its player lacks and holds. */
export function parseRecipeNeeds(raw: string): RecipeNeeds | undefined {
  const text = raw.normalize('NFC').trim();
  const [first = '', ...rest] = text.split('\n');
  const head = NEEDS.exec(first);
  if (head === null) return undefined;
  const parts = rest.join('\n').split(/\n\s*\nMentre hai già:\n/u);
  if (parts.length > 2) return undefined;
  const lacking = itemsOf((parts[0] as string).split('\n'));
  const held = parts[1] === undefined ? [] : itemsOf(parts[1].split('\n'));
  if (lacking === undefined || held === undefined || lacking.length === 0) return undefined;
  return { player: head[1] as string, name: head[2] as string, lacking, held };
}

/** The recipe made `raw` tells, if one: whose, what it took and gave, and its story. */
export function parseRecipeMade(raw: string): RecipeMade | undefined {
  const paras = raw
    .normalize('NFC')
    .trim()
    .split(/\n\s*\n/u);
  const [first = '', ...rest] = (paras[0] as string).split('\n');
  const head = MADE.exec(first);
  const got = GOT.exec(paras.at(-1) as string);
  if (head === null || got === null || paras.length < 3) return undefined;
  const used = itemsOf(rest);
  const made = listedOf([`${got[2] as string} x${got[1] ?? '1'}`]);
  if (used === undefined || used.length === 0 || made === undefined) return undefined;
  const story = paras.slice(1, -1).join('\n\n').trim();
  return { player: head[1] as string, used, made, story: story === '' ? null : story };
}

/**
 * A recipe being created (`/generaricetta`, #24): its preview, replying to the command, with its
 * buttons; the made recipe's shape after a `/ricetta <name>` line, and its cost. The bot may edit it
 * while its buttons are pressed; the last version counts. A text may follow its cost (that its item
 * is to be a place's requirement, `⚠️ Questo oggetto diventerà un requisito d'accesso per …`).
 */
export interface RecipePreview {
  /** The recipe's name, as its `/ricetta` line gives it. */
  name: string;
  /** Its author, as the preview names them. */
  player: string;
  used: Listed[];
  /** What it gives, its rarity the recipe's level (`L<n>`). */
  made: Listed;
  /** Its description, the story a recipe made recites (`e …`); none if none. */
  story: string | null;
  /** Its cost in coins (₭), beside its generator. */
  cost: number;
}

const PREVIEW = /^\/ricetta (.+)$/u;
const COST = /^Costo: ([\d.]+) ?₭(?:\n|$)/u;
const CREATED =
  /^La tua idea si materializza\.\.\. hai creato la ricetta (.+)! Hai consumato ([\d.]+) ?₭\.?$/su;
const coins = (s: string): number => Number(s.replace(/\./gu, ''));

/**
 * The preview `raw` is, if a recipe's being created: its name, author, ingredients, product, story,
 * cost. Its cost follows its product; the bot may say more after it, which is left out.
 */
export function parseRecipePreview(raw: string): RecipePreview | undefined {
  const paras = raw
    .normalize('NFC')
    .trim()
    .split(/\n\s*\n/u);
  const head = PREVIEW.exec(paras[0] ?? '');
  const at = paras.findLastIndex((p, i) => COST.test(p) && GOT.test(paras[i - 1] ?? ''));
  const cost = COST.exec(paras[at] ?? '');
  if (head === null || cost === null || at < 3) return undefined;
  const made = parseRecipeMade(paras.slice(1, at).join('\n\n'));
  if (made === undefined) return undefined;
  return { name: (head[1] as string).trim(), ...made, cost: coins(cost[1] as string) };
}

/** The recipe created, if `raw` is its outcome: its name and what it cost. */
export function parseRecipeCreated(raw: string): { name: string; cost: number } | undefined {
  const m = CREATED.exec(raw.normalize('NFC').trim());
  return m === null ? undefined : { name: (m[1] as string).trim(), cost: coins(m[2] as string) };
}

/** How long after its preview a recipe's outcome may come (its buttons pressed). */
export const RECIPE_WAIT_MS = 15 * 60_000;

/** A preview waiting for its outcome: where, when its latest version came, and its message's id. */
export interface WaitingPreview extends RecipePreview {
  chat: string;
  t: number;
  message: string | null;
}

/**
 * The recipes being created (#24): each chat's previews, the latest version of each (an edit
 * replaces it), until its outcome names it (same name, same cost) within `RECIPE_WAIT_MS`, when the
 * recipe is created; a preview with no outcome (refused, cancelled, expired) is forgotten. The
 * previews waiting are the parser's to keep across a restart (`kept`).
 */
export class RecipeWatch {
  private previews: WaitingPreview[];

  /** `kept`: the previews waiting at its last stop (`kept()`). */
  constructor(kept: readonly WaitingPreview[] = []) {
    this.previews = [...kept];
  }

  /** The previews waiting, to keep across a restart. */
  kept(): WaitingPreview[] {
    return [...this.previews];
  }

  /** A message of the bot's at `t`: kept if it is a preview; true if so. */
  preview(m: { chat: string; text: string; id?: string | undefined }, t: number): boolean {
    const p = parseRecipePreview(m.text);
    if (p === undefined) return false;
    this.previews = this.previews.filter(
      (x) => t - x.t <= RECIPE_WAIT_MS && !(x.chat === m.chat && x.name === p.name)
    );
    this.previews.push({ ...p, chat: m.chat, t, message: m.id ?? null });
    return true;
  }

  /** Which preview the bot's message `m` at `t` is the outcome of, one sent before it: -1 if none. */
  private of(m: { chat: string; text: string; id?: string | undefined }, t: number): number {
    const c = parseRecipeCreated(m.text);
    if (c === undefined) return -1;
    this.previews = this.previews.filter((x) => t - x.t <= RECIPE_WAIT_MS);
    // By their ids: a preview's time is its latest edit's.
    return this.previews.findLastIndex(
      (x) =>
        x.chat === m.chat &&
        x.name === c.name &&
        x.cost === c.cost &&
        compare({ chat: x.chat, id: x.message, t: x.t }, { chat: m.chat, id: m.id, t }) <= 0
    );
  }

  /** Whether a preview waits for the outcome `m`, a message of the bot's at `t`. */
  waits(m: { chat: string; text: string; id?: string | undefined }, t: number): boolean {
    return this.of(m, t) >= 0;
  }

  /** A message of the bot's at `t`: the recipe it creates, with its preview, if it is its outcome. */
  created(
    m: { chat: string; text: string; id?: string | undefined },
    t: number
  ): (RecipePreview & { message: string | null }) | undefined {
    const i = this.of(m, t);
    if (i < 0) return undefined;
    const [{ chat: _, t: __, ...p }] = this.previews.splice(i, 1) as [WaitingPreview];
    return p;
  }
}
