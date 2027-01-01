/**
 * The ingredient picker of `/generaricetta` (docs/game-bots.md §5.14), as the `loregame` parser
 * reads the items it names. Pure.
 *
 * The picker lists the game's items on its buttons, a page at a time, those nobody has owned yet
 * included, and is edited in place as they are pressed. It names an item in two ways:
 *
 * - **In its text, once selected**: a `▫️ <item> [<rarity>][ [<tag>]…]` line under `Ingredienti
 *   selezionati (per tier):`, its name whole, however long [M: 58 of 58]. One that does not end in
 *   its rarity and tags is not read.
 * - **On a button**: `▫️ <item>`, or `✅ <item>` once selected, a long label cut at `...`. A label
 *   that ends so is never read, since a cut name is no item's (one that ends so by itself cannot be
 *   told from it). A label tells the item's rarity and tags where it ends in them; else its rarity is
 *   the active filter's, where that names one code (`[M2]`, `[L1]`), and its tags are not told.
 *
 * A name typed in place of a button has the picker shown anew, under what the bot says of it.
 *
 * **A page of it** (`parsePickerPage`) says which it is (`Pagina <n>/<m>`; the only one where nothing
 * says so nor turns it), its filter, how many items are selected, and the labels it cuts: what a
 * complete look at the menu is made of (src/looks.ts).
 *
 * The other buttons (the pages', the filters', the confirmation's) start with neither mark, and the
 * filter menus are other texts: none of them names an item. Without buttons (an export), the text
 * alone is read.
 */
import { listedOf } from '#src/inventory.ts';

/** An item the picker names. */
export interface PickerItem {
  item: string;
  /** Its rarity; empty where the picker does not tell it. */
  rarity: string;
  /** Its tags; none (`null`) where the picker does not tell them. */
  tags: string[] | null;
}

/**
 * The picker: its first line, or that line after what the bot says of the name just typed
 * (`Oggetto non trovato!`, `Aggiunto <item> … (2/7).`: whatever it says, on lines of its own), with
 * its count then.
 */
export const PICKER =
  /^(?:Seleziona ingredienti per la ricetta\n|(?!Stai per )[\s\S]+?\n\s*\nSeleziona ingredienti per la ricetta\n(?:[\s\S]*?\n)?Selezionati: \d+\/\d+)/u;
/** Whether `text` is the picker as shown anew to a player who typed a name: never a flow's first. */
export const isPickerAgain = (text: string): boolean => {
  const said = text.normalize('NFC').trim();
  return PICKER.test(said) && !said.startsWith('Seleziona ingredienti per la ricetta\n');
};
const SELECTED = /^Ingredienti selezionati\b.*:$/u;
const MARK = /^(?:▫|✅)\uFE0F? /u;
const FILTER = /^Filtro attivo: (.+)$/mu;
/** A code a filter names: a faction's ladder step, or a craft's level. */
const CODE = /\[([BMNL]\d+)\]/gu;

/** An item's lines, read as an inventory's are but for the count; none if not whole. */
const itemOf = (lines: readonly string[]): PickerItem | undefined => {
  const read = listedOf([`${lines.join('\n')} x1`]);
  return read && { item: read.item, rarity: read.rarity, tags: read.tags };
};

/** The items the picker's text lists as selected. A name may run over several lines. */
function selectedIn(text: string): PickerItem[] {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => SELECTED.test(l));
  if (from < 0) return [];
  const items: PickerItem[] = [];
  let name: string[] | undefined;
  for (const line of lines.slice(from + 1)) {
    if (MARK.test(line)) name = [line.replace(MARK, '')];
    else name?.push(line);
    const item = name && itemOf(name);
    if (item === undefined) continue;
    items.push(item);
    name = undefined;
  }
  return items;
}

/** The item a button's label names whole, if one; `rarity`, the active filter's. */
function itemOn(label: string, rarity: string): PickerItem | undefined {
  if (!MARK.test(label)) return undefined;
  const name = label.replace(MARK, '').trim();
  if (name === '' || name.endsWith('...')) return undefined;
  const told = itemOf([name]);
  if (told !== undefined) return told;
  // Its name alone, read with a rarity put after it: a level range is no part of it.
  const bare = itemOf([`${name} [X]`]);
  return bare && { item: bare.item, rarity, tags: null };
}

/**
 * The items a message of the bot's names as the ingredient picker, each once, those its text lists
 * first; none (`undefined`) if it is not the picker. `buttons`, its labels, if known.
 */
export function parsePicker(
  raw: string,
  buttons?: readonly (readonly string[])[]
): PickerItem[] | undefined {
  const text = raw.normalize('NFC').trim();
  if (!PICKER.test(text)) return undefined;
  const rarity = filteredBy(FILTER.exec(text)?.[1] ?? '') ?? '';
  const items = new Map<string, PickerItem>();
  const labelled = (buttons ?? []).flat().map((l) => itemOn(l.normalize('NFC').trim(), rarity));
  for (const i of [...selectedIn(text), ...labelled])
    if (i !== undefined && !items.has(i.item)) items.set(i.item, i);
  return [...items.values()];
}

/** A page of the picker, as its text and its buttons tell it. */
export interface PickerPage {
  number: number;
  of: number;
  /** Its filter, as written (`Nessuno`: none). */
  filter: string;
  /** How many items are selected. */
  selected: number;
  /** The names its buttons cut, as far as they show them; one not read is given whole. */
  cut: string[];
}

const HEAD = 'Seleziona ingredienti per la ricetta\n';
const PAGE = /^Pagina (\d+)\/(\d+)$/mu;
/** A button that turns the page, or its lock at an end: a picker of one page has none. */
const TURNER = /^(?:◀|▶|🔒)\uFE0F?$/u;
const COUNT = /^Selezionati: (\d+)\/\d+/mu;
/** A cut's end: its dots, and what is left of a character it went through. */
const CUT = /[\uD800-\uDFFF\uFFFD]*\.\.\.$/u;

/** The rarity a filter names; none (`null`) for no filter; `undefined` for one that names no one. */
export function filteredBy(filter: string): string | null | undefined {
  if (filter === 'Nessuno') return null;
  const codes = [...filter.matchAll(CODE)];
  return codes.length === 1 ? codes[0]?.[1] : undefined;
}

/**
 * The page a message of the bot's shows as the ingredient picker; none if it is not the picker, or
 * if its page, its filter, its count or its buttons are not told (an export's). One that names no
 * page is the first of one, if it lists an item and no button of it turns the page.
 */
export function parsePickerPage(
  raw: string,
  buttons?: readonly (readonly string[])[]
): PickerPage | undefined {
  const all = raw.normalize('NFC').trim();
  if (buttons === undefined || !PICKER.test(all)) return undefined;
  const text = all.slice(all.lastIndexOf(HEAD));
  const labels = buttons.flat().map((l) => l.normalize('NFC').trim());
  const only =
    labels.some((l) => MARK.test(l) && l.replace(MARK, '').trim() !== '') &&
    !labels.some((l) => TURNER.test(l));
  const page = PAGE.exec(text) ?? (only ? ['', '1', '1'] : null);
  const filter = FILTER.exec(text)?.[1]?.trim();
  const count = COUNT.exec(text);
  if (page === null || filter === undefined || count === null) return undefined;
  const [number, of] = [Number(page[1]), Number(page[2])];
  if (number < 1 || number > of) return undefined;
  const cut = labels.flatMap((label) => {
    if (!MARK.test(label) || itemOn(label, '') !== undefined) return [];
    const name = label.replace(MARK, '').replace(CUT, '');
    return name.trim() === '' ? [] : [name];
  });
  return { number, of, filter, selected: Number(count[1]), cut };
}

/** The pickers remembered, each with what it told. */
const KEPT_PICKERS = 50;

/**
 * What each picker told already, by its message: its pages turned back and forth name the same
 * items at each edit, and each is news once, or again when told otherwise (its rarity, once
 * selected).
 */
export class PickerWatch {
  private readonly told = new Map<string, Set<string>>();
  /** The pages each picker showed with nothing selected, by its filter. */
  private readonly pages = new Map<
    string,
    Map<string, { of: number; seen: Map<number, string> }>
  >();

  /**
   * Whether `page` of the picker `message` of `chat`, with its `items`, is one a complete look needs
   * and was not told yet: nothing selected, under no filter or one rarity's. A page that changed, or
   * another count of pages, has the others told again: the look starts anew.
   */
  turned(
    chat: string,
    message: string | undefined,
    page: PickerPage | undefined,
    items: readonly PickerItem[]
  ): boolean {
    if (message === undefined || page === undefined || page.selected > 0) return false;
    if (filteredBy(page.filter) === undefined) return false;
    const key = `${chat}\n${message}`;
    const filters =
      this.pages.get(key) ?? new Map<string, { of: number; seen: Map<number, string> }>();
    this.pages.delete(key);
    this.pages.set(key, filters);
    if (this.pages.size > KEPT_PICKERS) this.pages.delete(this.pages.keys().next().value as string);
    const shows = JSON.stringify([items.map((i) => [i.item, i.rarity]), page.cut]);
    const was = filters.get(page.filter);
    const before = was?.of === page.of ? was.seen.get(page.number) : undefined;
    if (before === shows) return false;
    const seen = was?.of === page.of && before === undefined ? was.seen : new Map<number, string>();
    seen.set(page.number, shows);
    filters.set(page.filter, { of: page.of, seen });
    return true;
  }

  /** Those of `items` the picker `message` of `chat` had not told so yet. */
  fresh(
    chat: string,
    message: string | undefined,
    items: readonly PickerItem[]
  ): readonly PickerItem[] {
    if (message === undefined) return items;
    const key = `${chat}\n${message}`;
    const told = this.told.get(key) ?? new Set<string>();
    this.told.delete(key);
    this.told.set(key, told);
    if (this.told.size > KEPT_PICKERS) this.told.delete(this.told.keys().next().value as string);
    return items.filter((i) => {
      const as = JSON.stringify([i.item, i.rarity, i.tags]);
      return !told.has(as) && told.add(as);
    });
  }
}
