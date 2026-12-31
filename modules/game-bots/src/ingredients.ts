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
  const codes = [...(FILTER.exec(text)?.[1] ?? '').matchAll(CODE)].map((c) => c[1] as string);
  const rarity = codes.length === 1 ? (codes[0] as string) : '';
  const items = new Map<string, PickerItem>();
  const labelled = (buttons ?? []).flat().map((l) => itemOn(l.normalize('NFC').trim(), rarity));
  for (const i of [...selectedIn(text), ...labelled])
    if (i !== undefined && !items.has(i.item)) items.set(i.item, i);
  return [...items.values()];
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
