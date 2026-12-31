/**
 * Why @LoreGameBot refuses a step of a generator's flow (docs/game-bots.md §5.13, §5.14), as its
 * message says it, with the amounts it names: a refusal that ends the flow, or one that keeps it
 * open (`… Riprova.`). Pure. Which messages are refusals is `generatorStepOf`'s to say
 * (src/generators.ts); one of no format read here is `other`.
 */

/**
 * Why: `item`, the generator (or an item) not held; `coins`, `level`, too few; `registered`, a player
 * not registered; `flood`, a command too soon after another; `length`, a text too short or long;
 * `emoji`, one where none may be, or something else where one must; `picture`, `file`, `size`, not
 * what it asks for; `script`, one that does not compile; `season`, `faction`, not allowed there;
 * `exists`, a name taken; `several`, a name many items match; `unknown`, a name no item matches;
 * `equippable`, an item that is not; `buttons`, a picker not answered with its buttons; `text`,
 * anything but the name asked.
 */
export const REFUSAL_REASONS = [
  'item',
  'coins',
  'level',
  'registered',
  'flood',
  'length',
  'emoji',
  'picture',
  'file',
  'size',
  'script',
  'season',
  'faction',
  'exists',
  'several',
  'unknown',
  'equippable',
  'buttons',
  'text',
  'other',
] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

/** An item a refusal lists: its name and rarity, as its line gives them. */
export interface RefusedItem {
  item: string;
  rarity: string;
}

/** A refusal: why, and what it names, each absent where it names none. */
export interface Refusal {
  reason: RefusalReason;
  /** The coins it asks for, at least. */
  coins?: number;
  /** The level it asks for, at least. */
  level?: number;
  /** A text's length: more than `min` characters and fewer than `max`, as the bot says it. */
  min?: number;
  max?: number;
  /** The largest file it takes, in MB. */
  mb?: number;
  /** The place a season is made from, by its code. */
  place?: string;
  /** The name typed that many items match, and those it lists. */
  query?: string;
  items?: RefusedItem[];
}

const num = (s: string | undefined): number => Number((s ?? '').replaceAll('.', ''));

/** `Troppi oggetti trovati …`'s lines, `  - <item> [<code>]…`: a name may run over lines. */
function itemsIn(text: string): RefusedItem[] {
  return text.split(/\n {2}- /u).flatMap((l, i): RefusedItem[] => {
    const m =
      i === 0
        ? null
        : /^(.+?)(?: \([\d -]+\))? \[([A-Z]+\d*\+?)\](?: ?\[[a-z][^\]\n]*\])*$/su.exec(l.trim());
    return m === null ? [] : [{ item: m[1] as string, rarity: m[2] as string }];
  });
}

/** Each format, and what it says; the first that matches. */
const FORMATS: readonly (readonly [RegExp, (m: RegExpExecArray) => Refusal])[] = [
  [/^Non possiedi l'oggetto!$/u, () => ({ reason: 'item' })],
  [/^Devi avere almeno (\d[\d.]*) ?₭!$/u, (m) => ({ reason: 'coins', coins: num(m[1]) })],
  [/^Devi essere almeno di livello (\d+)!$/u, (m) => ({ reason: 'level', level: num(m[1]) })],
  [/^Non sei registrato! /u, () => ({ reason: 'registered' })],
  [/^Stai calmo maschio\.\.\.$/u, () => ({ reason: 'flood' })],
  [
    /^La lunghezza d.+ dev'essere (?:superiore a|tra) (\d+)(?: caratteri e inferiore a| e) (\d+)/u,
    (m) => ({ reason: 'length', min: num(m[1]), max: num(m[2]) }),
  ],
  [/^(?:Non puoi usare emoji|Manda solo emoji)/u, () => ({ reason: 'emoji' })],
  [/^Manda (?:un'immagine valida|una foto)/u, () => ({ reason: 'picture' })],
  [/^Manda il file /u, () => ({ reason: 'file' })],
  [
    /^Il file supera la dimensione massima .*?(\d+) ?MB!/u,
    (m) => ({ reason: 'size', mb: num(m[1]) }),
  ],
  [/^Errore durante la compilazione dello script/u, () => ({ reason: 'script' })],
  [
    /^Puoi generare una nuova stagione solo da \[([A-Z]+\d+)\]!$/u,
    (m) => ({ reason: 'season', place: m[1] as string }),
  ],
  [/^Non puoi generare .+ in questa stagione!$/u, () => ({ reason: 'season' })],
  [/^Non puoi generare .+ per questa fazione!$/u, () => ({ reason: 'faction' })],
  [/^L'oggetto esiste già!$/u, () => ({ reason: 'exists' })],
  [
    /^Troppi oggetti trovati con quel nome \((.*?)\)(?:\n|$)/su,
    (m) => ({ reason: 'several', query: m[1] as string, items: itemsIn(m.input) }),
  ],
  [
    /^(?:Non è stato trovato nessun oggetto|Non hai nessun oggetto con questo nome)/u,
    () => ({ reason: 'unknown' }),
  ],
  [/^L'oggetto non è equipaggiabile!/u, () => ({ reason: 'equippable' })],
  [/^Usa i bottoni qui sopra /u, () => ({ reason: 'buttons' })],
  [/^Manda il nome /u, () => ({ reason: 'text' })],
];

/** What the refusal `raw` says. */
export function refusalOf(raw: string): Refusal {
  const text = raw.normalize('NFC').trim();
  for (const [format, read] of FORMATS) {
    const m = format.exec(text);
    if (m !== null) return read(m);
  }
  return { reason: 'other' };
}
