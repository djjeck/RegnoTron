/**
 * @LoreGameBot's generators (docs/game-bots.md §5.13), as the `loregame` parser reads them: each
 * `/genera…` command a conversation of questions, then a confirmation of what is about to be made,
 * a button, and its outcome. Pure, but for what a plugin hands it.
 *
 * - **The confirmation** replies to the player's command (so it is theirs) and names what it makes,
 *   its question on the same line or after a blank one:
 *   "Stai per generare l'oggetto <name>[ per la stagione …]. Sei sicuro?", "Stai per generare il
 *   guardiano <name>. …", "Stai per generare la stagione <name>. …", "Stai per generare una nuova
 *   storia che recita: …" (or "una storia [<code>] per <faction> …", "Stai per aggiungere una
 *   storia per la stagione …"), "Stai per rendere usabile l'oggetto <name>. …", "Stai per
 *   assemblare l'equipaggiamento <name>. L'assemblaggio consuma il generatore e <n>₭. …", "Stai per
 *   duplicare l'equipaggiamento <item> dal tuo inventario. …".
 * - **The outcome** is a message of its own, replying to nothing [M: 550 of 550], within seconds of
 *   the button: "La tua idea si materializza... hai generato <item> [<rarity>]!", "… il guardiano
 *   <name> [L<n>]!", "… la stagione <name> [<code>]!" (and "Tutti i generatori di stagione de
 *   <faction> sono stati rimossi!"), "… una nuova storia [<code>]!"; "Oggetto reso usabile con
 *   successo!" (or "Script installato con successo!"); "Il tuo equipaggiamento prende forma... hai
 *   assemblato e ottenuto 1x <item>!"; "Hai duplicato <item>!". It may end in a reward, "Hai
 *   ottenuto <n>₭!". `GenerationWatch` pairs it with the confirmation it answers: by the name it
 *   repeats, or, for a story or an item made usable, which name nothing, by its words ("Script
 *   installato …" is a script's, "Oggetto reso usabile …" anything else's; a story's place), then
 *   the one whose button was just pressed, then the oldest waiting in its chat (a player's latest
 *   confirmation only). The outcome takes from its confirmation what it does not say: the name of
 *   an item made usable, a story's text (#20). What an item made usable holds is told by the
 *   messages between (src/utility-content.ts).
 *
 * Each generator used is one of its kind consumed: "un generatore di oggetti" … (`GENERATORS`).
 *
 * **A restart** between a confirmation and its outcome loses nothing: the confirmations waiting are
 * the parser's to keep in its store (`GenerationWatch.kept`), each with its own 15 minutes.
 */
import { z } from 'zod';
import { PICKER } from '#src/ingredients.ts';
import { type Listed } from '#src/inventory.ts';
import { compare } from '#src/order.ts';

/** What a generator makes, but a recipe (src/recipes.ts), which is created another way. */
export const GENERATED_KINDS = [
  'item',
  'story',
  'guardian',
  'season',
  'utility',
  'equipment',
  'blueprint',
] as const;
export type GeneratedKind = (typeof GENERATED_KINDS)[number];

/** Everything a `/genera…` command makes, a recipe too: every kind the parser publishes. */
export const FLOW_KINDS = [...GENERATED_KINDS, 'recipe'] as const;
/**
 * A generator's conversation (docs/game-bots.md §5.13, §5.14, #27): one of the eight `/genera…`
 * commands, by the kind it makes; a recipe's too.
 */
export type FlowKind = (typeof FLOW_KINDS)[number];

/** The generator each kind consumes, as an inventory names it. */
export const GENERATORS: Record<FlowKind, string> = {
  item: 'un generatore di oggetti',
  story: 'un generatore di storie',
  guardian: 'un generatore di guardiani',
  season: 'un generatore di stagioni',
  utility: 'un generatore di utilizzi',
  equipment: 'un generatore di equipaggiabili',
  blueprint: 'un generatore di blueprint',
  recipe: 'un generatore di ricette',
};

/** A confirmation: what is about to be made, and what it costs beside its generator. */
export interface GenerationAsked {
  kind: GeneratedKind;
  /** What it names (an item, a guardian, a season); none for a story. */
  name: string | null;
  /** A story's text, as its confirmation recites it (#20); none for another kind. */
  text: string | null;
  /**
   * A story's place, by the code its confirmation names before its text (`una storia [B3] per …`,
   * `… per la stagione <place> [M2] che recita …`), which its outcome repeats; none if it names
   * none (`per tutte le stagioni`), or for another kind.
   */
  code: string | null;
  /** Coins it costs (equipment), 0 else. */
  cost: number;
  /**
   * An item made usable: what it holds, as its confirmation names it, in the bot's words (`il
   * messaggio`, `l'audio`, `lo script`, `la GIF`, `l'immagine`); none if it names none, or for
   * another kind (#33).
   */
  what: string | null;
}

/** An outcome: what was made. */
export interface Generated {
  kind: GeneratedKind;
  /** Its name (none for a story, or an item made usable). */
  name: string | null;
  /** Its code: an item's rarity, a guardian's level (`L3`), a season's or a story's place. */
  code: string | null;
  /** What an item made's outcome says after its rarity, and its level range; none for another kind. */
  extra?: { tags: string[]; level: Listed['level'] };
  /** The item it gave its player (equipment assembled, a blueprint's copy). */
  gained: Omit<Listed, 'qty'> | null;
  /** Coins it gave ("Hai ottenuto <n>₭!"). */
  reward: number;
  /** A season made: the faction whose season generators were all removed. */
  removed: 'Bene' | 'Male' | 'Neutrale' | null;
  /** An item made usable: its outcome says a script was installed, or not; none for another kind. */
  script?: boolean;
}

const num = (s: string): number => Number(s.replaceAll('.', ''));
const tagsOf = (s: string): string[] =>
  [...s.matchAll(/\[([a-z][^\]\n]*)\]/gu)].map((t) => t[1] as string);
/** An item as the bot writes it: "<name>[ (<low> - <high>)] [<rarity>][ [<tag>]…]". */
const ITEM = String.raw`(.+?)(?: \((\d+)(?: - (\d+))?\))? \[([A-Z]+\d*\+?)\]((?: ?\[[a-z][^\]\n]*\])*)`;

function itemOf(m: RegExpExecArray, at: number): Omit<Listed, 'qty'> {
  return {
    item: m[at] as string,
    rarity: m[at + 3] as string,
    tags: tagsOf(m[at + 4] ?? ''),
    level:
      m[at + 1] === undefined
        ? null
        : { low: Number(m[at + 1]), high: Number(m[at + 2] ?? m[at + 1]) },
  };
}

/**
 * A story's text, as its confirmation recites it after its colon, in quotes and a full stop before
 * its question [M: every one of the exports' since the reset]: `… che recita: "<text>". Sei
 * sicuro?` (a new story's, "Stai per generare una nuova storia …", or one added to a place's, "Stai
 * per aggiungere una storia per <place> …"); `… per la stagione <name>: <text>` too. The text as its
 * player wrote it, lines and inner quotes kept; none if it recites nothing.
 */
function storyText(text: string): string | null {
  const m =
    /^Stai per (?:generare|aggiungere) una (?:nuova )?storia.*?(?: che recita| per la stagione [^:\n]+?):\s*([\s\S]*)$/u.exec(
      text
    );
  let recited = (m?.[1] ?? '').replace(/\s*Sei sicuro\?\s*$/u, '').trim();
  // Its quotes, and the full stop after them.
  const quoted = /^"([\s\S]*)"\.?$/u.exec(recited);
  if (quoted !== null) recited = (quoted[1] as string).trim();
  return recited === '' ? null : recited;
}

/**
 * A story's place's code, as its confirmation names it before its text (the last `[<code>]` before
 * its first colon, "che recita:"'s or a season's), if it does.
 */
function storyCode(text: string): string | null {
  const head = /^[^:\n]*/u.exec(text)?.[0] ?? '';
  return [...head.matchAll(/\[([A-Z]+\d+)\]/gu)].at(-1)?.[1] ?? null;
}

/**
 * What an item made usable holds, as its confirmation names it (`… Questa operazione non può
 * essere annullata e <what> non potrà più essere modificat<o/a>. Sei sicuro?`), in the bot's words;
 * none if it names none (#33).
 */
function utilityWhat(text: string): string | null {
  return /annullata e (.+?) non potrà più essere modificat[oa]\./su.exec(text)?.[1] ?? null;
}

/** The confirmation `raw` is, if one (its first line: a story's text follows). */
export function parseGenerationAsked(raw: string): GenerationAsked | undefined {
  const text = raw.normalize('NFC').trim();
  const none = { text: null, code: null, cost: 0, what: null };
  let m: RegExpExecArray | null;
  if (
    (m = /^Stai per generare l'oggetto (.+?)(?: per la stagione .+)?\.\s+Sei sicuro\?$/su.exec(
      text
    ))
  )
    return { kind: 'item', name: m[1] as string, ...none };
  if ((m = /^Stai per generare il guardiano (.+)\.\s+Sei sicuro\?$/su.exec(text)))
    return { kind: 'guardian', name: m[1] as string, ...none };
  if ((m = /^Stai per generare la stagione (.+)\.\s+Sei sicuro\?$/su.exec(text)))
    return { kind: 'season', name: m[1] as string, ...none };
  if (/^Stai per (?:generare una (?:nuova )?storia|aggiungere una storia)\s/u.test(text))
    return { ...none, kind: 'story', name: null, text: storyText(text), code: storyCode(text) };
  // Its name up to the sentence after it: a name may hold a full stop of its own (#33).
  if (
    (m =
      /^Stai per rendere usabile l'oggetto (.+)\.\s+Questa operazione non può essere annullata /su.exec(
        text
      ) ?? /^Stai per rendere usabile l'oggetto (.+?)\.\s/su.exec(text))
  )
    return { kind: 'utility', name: m[1] as string, ...none, what: utilityWhat(text) };
  if (
    (m =
      /^Stai per assemblare l'equipaggiamento (.+?)\.\s+L'assemblaggio consuma il generatore e (\d[\d.]*) ?₭\./su.exec(
        text
      ))
  )
    return { kind: 'equipment', name: m[1] as string, ...none, cost: num(m[2] as string) };
  if (
    (m =
      /^Stai per duplicare (?:l'equipaggiamento (.+)|un equipaggiamento assemblato) dal tuo inventario\./su.exec(
        text
      ))
  )
    return { kind: 'blueprint', name: m[1] ?? null, ...none };
  return undefined;
}

const MADE = 'La tua idea si materializza... hai generato ';
const FACTIONS: Record<string, 'Bene' | 'Male' | 'Neutrale'> = {
  'Il Bene': 'Bene',
  'Il Male': 'Male',
  'Il Neutrale': 'Neutrale',
};

/** The outcome `raw` is, if one: its first line, and the reward and removal after it. */
export function parseGenerated(raw: string): Generated | undefined {
  const text = raw.normalize('NFC').trim();
  const reward = /^Hai ottenuto (\d[\d.]*) ?₭!$/mu.exec(text);
  const gone =
    /^Tutti i generatori di stagione de (Il (?:Bene|Male|Neutrale)) .*sono stati rimossi!$/mu.exec(
      text
    );
  const base = {
    reward: reward === null ? 0 : num(reward[1] as string),
    removed: gone === null ? null : (FACTIONS[gone[1] as string] ?? null),
    gained: null,
  };
  // A name may run over lines (players write them): the outcome is its first paragraph.
  const first = text.split(/\n\s*\n/u)[0] ?? '';
  let m: RegExpExecArray | null;
  if (first.startsWith(MADE)) {
    const what = first.slice(MADE.length);
    if ((m = /^il guardiano (.+) \[(L\d+)\]!$/u.exec(what)))
      return { kind: 'guardian', name: m[1] as string, code: m[2] as string, ...base };
    if ((m = /^la stagione (.+) \[([A-Z]+\d+)\]!$/u.exec(what)))
      return { kind: 'season', name: m[1] as string, code: m[2] as string, ...base };
    if ((m = /^una nuova storia \[([^\]\n]+)\](?: per .+)?!$/u.exec(what)))
      return { kind: 'story', name: null, code: m[1] as string, ...base };
    if ((m = new RegExp(String.raw`^${ITEM}!$`, 'su').exec(what))) {
      const made = itemOf(m, 1);
      const extra = { tags: made.tags, level: made.level };
      return { kind: 'item', name: made.item, code: made.rarity, ...base, extra };
    }
    return undefined;
  }
  if (first === 'Oggetto reso usabile con successo!' || first === 'Script installato con successo!')
    return {
      kind: 'utility',
      name: null,
      code: null,
      ...base,
      script: first.startsWith('Script '),
    };
  if (
    (m = new RegExp(
      String.raw`^Il tuo equipaggiamento prende forma\.\.\. hai assemblato e ottenuto 1x ${ITEM}!$`,
      'su'
    ).exec(text))
  ) {
    const gained = itemOf(m, 1);
    return { kind: 'equipment', name: gained.item, code: gained.rarity, ...base, gained };
  }
  if ((m = new RegExp(String.raw`^Hai duplicato ${ITEM}!$`, 'su').exec(text))) {
    const gained = itemOf(m, 1);
    return { kind: 'blueprint', name: gained.item, code: gained.rarity, ...base, gained };
  }
  return undefined;
}

/**
 * The pictures a message may carry, as the connector describes it (#33): a photo, a GIF
 * (`animation`), or a picture sent as a file (`file`: a document of an image type). The account's
 * `photo` fetches a photo alone.
 */
export const PICTURE_KINDS = ['photo', 'animation', 'file'] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

/** The picture a message carries (`PICTURE_KINDS`), if one; none for anything else. */
export function pictureKindOf(m: {
  media?: { kind: string } | undefined;
  document?: { mime: string } | undefined;
}): PictureKind | null {
  const kind = m.media?.kind;
  if (kind === 'photo' || kind === 'animation') return kind;
  return kind === 'file' && m.document?.mime.startsWith('image/') === true ? 'file' : null;
}

/** What a `/usa`'s answer shows its picture as (#33, #36): a picture, or a link's preview. */
export const USE_MEDIA = [...PICTURE_KINDS, 'preview'] as const;

/**
 * The picture a message's link preview shows (#36, MegaBotTron1999's D250), if it may: some items
 * made usable answer `/usa` with a text hiding a link to their picture, which Telegram shows as the
 * link's preview, under the text. One whose picture the connector reports (`photo`), or one
 * Telegram had not built yet (`pending`, its picture told only when fetched later); its page's
 * `url`, none if not told. None for a preview without a picture, or one whose network does not say
 * (the Bot API), nor for a message of another kind.
 */
export function previewPictureOf(m: {
  media?: { kind: string; url?: string; photo?: boolean; pending?: boolean } | undefined;
}): { url: string | null; pending: boolean } | null {
  const p = m.media;
  if (p?.kind !== 'preview' || (p.photo !== true && p.pending !== true)) return null;
  return { url: p.url ?? null, pending: p.photo !== true };
}

/**
 * What the content of an item made usable is: a `text`, a picture (`PICTURE_KINDS`), an `audio`, a
 * `voice` note, a `video` (a round one too), a `sticker`, a `script` (a `.ts` file), or anything
 * else (`other`).
 */
export const CONTENT_KINDS = [
  'text',
  ...PICTURE_KINDS,
  'audio',
  'voice',
  'video',
  'sticker',
  'script',
  'other',
] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** A script's trial run beside the first, in a message of the bot's of its own. */
export interface TrialRun {
  message: string;
  /** The bot's message, whole. */
  text: string;
  /** It replies to nothing, and several players' scripts could have been run. */
  unsure?: true | undefined;
}

/** What the bot said of a script's trial runs. */
export interface TrialRuns {
  /** The first, whole; none if not heard. */
  output?: string | null | undefined;
  /** The others, each a message of its own; absent without any. */
  outputs?: TrialRun[] | undefined;
}

/**
 * What an item made usable holds (#33): its player's message the bot took as its content, sent
 * between the bot's question and its confirmation (src/utility-content.ts), and what it carries.
 */
export interface UtilityContent extends TrialRuns {
  chat: string;
  message: string;
  /** The picture it carries; none for anything else (a text, an audio, a script). */
  media: PictureKind | null;
  /** What it is. */
  kind?: ContentKind | undefined;
  /** Its words, whole: a text's, or a file's or a picture's caption; none without. */
  text?: string | null | undefined;
  /** Its file's name, media type and size in bytes; none without one. */
  file?: { name: string; mime: string; size: number } | null | undefined;
  /** The page a link's preview under it is of; none without one. */
  url?: string | null | undefined;
  /**
   * Not sure to be the message the bot took: the confirmation names another kind, several messages
   * could be it (`others`), or it was found by a search in a chat of many (`via`).
   */
  unsure?: true | undefined;
  /**
   * The other messages that could be it as well, or that were first taken for it, their bytes kept;
   * absent without any.
   */
  others?: UtilityContent[] | undefined;
  /** Never heard: found by the state among the messages of its flow (docs/game-bots.md §6.9). */
  via?: 'search' | undefined;
  /** One of `others`: its bytes' id, once kept by the state; none if it holds none. */
  kept?: string | null | undefined;
}

/**
 * Where a content not heard is to be looked for: the ids of its chat after the bot's question and
 * before its confirmation, but those of the messages heard (`not`), which are not it; with the trial
 * runs heard, whose script is not known.
 */
export interface Sought extends TrialRuns {
  chat: string;
  after: string;
  before: string;
  not: string[];
}

/** What a content carries, beside its kind. */
const carriedFields = {
  text: z
    .string()
    .nullable()
    .optional()
    .describe("Its words, whole: a text's, or a file's or a picture's caption; none without"),
  file: z
    .object({
      name: z.string(),
      mime: z.string(),
      size: z.number().describe('In bytes'),
    })
    .nullable()
    .optional()
    .describe('The file it carries: its name, media type and size; none without one'),
  url: z
    .string()
    .nullable()
    .optional()
    .describe("The page a link's preview under it is of; none without one"),
};

const runsFields = {
  output: z
    .string()
    .nullable()
    .optional()
    .describe("A script: the bot's message of its trial run, whole; none if not heard"),
  outputs: z
    .array(
      z.object({
        message: z.string(),
        text: z.string(),
        unsure: z
          .literal(true)
          .optional()
          .describe("It could be another player's script's, sent meanwhile"),
      })
    )
    .optional()
    .describe("A script: the bot's other messages of its trial runs, whole; absent without any"),
};

const heldFields = {
  chat: z.string(),
  message: z.string(),
  media: z
    .enum(PICTURE_KINDS)
    .nullable()
    .describe('The picture it carries (a photo, a GIF, a picture sent as a file); none else'),
  kind: z
    .enum(CONTENT_KINDS)
    .optional()
    .describe('What it is: a text, a picture, an audio, a voice note, a video, a script, or else'),
  ...carriedFields,
};

/**
 * What an item made usable holds, its player's message (`UtilityContent`), as the parser publishes
 * it; what one published without a `kind` is, its `media` alone tells.
 */
export const contentSchema = z.object({
  ...heldFields,
  ...runsFields,
  unsure: z
    .literal(true)
    .optional()
    .describe(
      'Not sure to be the message the bot took: the confirmation names another kind, several messages could be it (`others`), or it was found by a search in a chat of many (`via`). Absent when sure'
    ),
  others: z
    .array(
      z.object({
        ...heldFields,
        kept: z
          .string()
          .nullable()
          .optional()
          .describe(
            "sha256:<hex> of its bytes, for the state's `media({ id })`; none if it holds none, absent while not fetched, or for a text"
          ),
      })
    )
    .optional()
    .describe(
      'The other messages that could be it as well, or were first taken for it; absent without any'
    ),
  via: z
    .literal('search')
    .optional()
    .describe('Its message was never heard: found among the ids of its flow'),
});

/** Where a content not heard is to be looked for (`Sought`). */
export const soughtSchema = z.object({
  chat: z.string(),
  after: z.string().describe("The bot's question's message id: it was sent after"),
  before: z.string().describe("The confirmation's message id: it was sent before"),
  not: z.array(z.string()).describe('The messages between them that were heard, and are not it'),
  ...runsFields,
});

/** What a message is made of, as `contentOf` reads it. */
export interface Carrying {
  text: string;
  media?: { kind: string; url?: string } | undefined;
  document?: { name: string; mime: string; size: number } | undefined;
}

/** What `m` is: the kind of what it carries. */
export function contentKindOf(m: Carrying): ContentKind {
  const picture = pictureKindOf(m);
  if (picture !== null) return picture;
  const carries = m.media?.kind;
  const mime = m.document?.mime ?? '';
  // By its name first: Telegram gives a `.ts` file a video's media type.
  if (m.document !== undefined && /\.ts$/iu.test(m.document.name)) return 'script';
  if (carries === 'voice' || carries === 'sticker') return carries;
  if (carries === 'video' || carries === 'round' || mime.startsWith('video/')) return 'video';
  if (carries === 'audio' || mime.startsWith('audio/')) return 'audio';
  // A link's preview is its text's.
  const alone = m.document === undefined && (carries === undefined || carries === 'preview');
  return alone ? 'text' : 'other';
}

/** What `m` carries beside its kind: its words, its file, its link preview's page. */
const carriedOf = (
  m: Carrying
): {
  text: string | null;
  file: { name: string; mime: string; size: number } | null;
  url: string | null;
} => ({
  text: m.text === '' ? null : m.text,
  file:
    m.document === undefined
      ? null
      : { name: m.document.name, mime: m.document.mime, size: m.document.size },
  url: m.media?.kind === 'preview' ? (m.media.url ?? null) : null,
});

/** A player's message as the content of an item made usable, `id` its message's. */
export const contentOf = (m: Carrying & { chat: string; id: string }): UtilityContent => ({
  chat: m.chat,
  message: m.id,
  media: pictureKindOf(m),
  kind: contentKindOf(m),
  ...carriedOf(m),
});

/** A confirmation waiting for its outcome: whose, where, when, and its message. */
export interface Waiting extends GenerationAsked {
  chat: string;
  /** The confirmation's message id, if known: a guardian's is a photo of it (#31). */
  message: string | null;
  /** The message it replies to, its player's command; none if not known. */
  command?: string | null;
  player: string;
  owner: boolean;
  t: number;
  /** When its button was pressed (ms), the bot having edited its buttons away; absent if not. */
  pressed?: number;
  /** An item made usable's content, as a store of 0.86.0 kept it in its confirmation. */
  content?: UtilityContent | null;
}

/** The kinds each content a confirmation names may be (`utilityWhat`), in the bot's words. */
const KINDS_OF: Readonly<Record<string, readonly ContentKind[]>> = {
  'il messaggio': ['text'],
  "l'audio": ['audio', 'voice'],
  'lo script': ['script'],
  'la GIF': ['animation', 'video'],
  "l'immagine": ['photo', 'file'],
};

/**
 * Whether a content of `kind` may be what its confirmation names (`what`): any may, where it names
 * none known. An export tells of a file only that there is one (`other`): any but a text.
 */
export function fitsWhat(kind: ContentKind | undefined, what: string | null): boolean {
  const kinds = what !== null && Object.hasOwn(KINDS_OF, what) ? KINDS_OF[what] : undefined;
  if (kind === undefined || kinds === undefined) return true;
  return kind === 'other' ? !kinds.includes('text') : kinds.includes(kind);
}

/** Whether what a confirmation names (`what`) is a text, whose words alone are the content. */
export const isWords = (what: string | null | undefined): boolean => what === 'il messaggio';

/** What a script is called in its confirmation. */
export const SCRIPT_WHAT = 'lo script';

/** How long a confirmation waits for its button: the player may think it over. */
export const GENERATION_WAIT_MS = 15 * 60_000;

/**
 * How long after its button an outcome comes, at most: the bot edits the confirmation, then tells
 * the outcome, within a second [M]. One pressed longer before was cancelled, or refused.
 */
export const PRESSED_MS = 10_000;

/** A generator's outcome, its player's. */
export interface PlayerGenerated extends Generated {
  player: string;
  owner: boolean;
  /** Coins it cost beside its generator, as its confirmation said. */
  cost: number;
  /** A story's text, as its confirmation recited it (#20); none for another kind. */
  text: string | null;
  /**
   * The confirmation's message id, if known (#31): a guardian's is a photo of it, the picture its
   * player gave (docs/game-bots.md §5.13).
   */
  confirmation: string | null;
  /** An item made usable: what it holds, as its confirmation named it (#33); none else. */
  what: string | null;
  /** An item made usable: its content, its player's message, if heard (#33); none else. */
  content: UtilityContent | null;
}

/** An outcome with the confirmation it answers, if one waits. */
export interface NextOutcome {
  made: Generated;
  waiting?: Waiting;
  /** The confirmation is of the outcome's words too: its name, its place, a script or not. */
  sure: boolean;
}

/**
 * The generators' outcomes, each paired with the confirmation it answers (§5.13), one sent before
 * it by their ids, whatever the order they were heard in: one naming what was made, by that name (a
 * confirmation's item, its full text for a blueprint); a story, or an item made usable, which name
 * nothing, by their words (a story's place, the code both name; a script installed, or an object
 * made usable), then the one whose button was just pressed, then the oldest waiting in that chat.
 * One no confirmation waits for, or whose confirmation is of a player not known, is told of no one.
 *
 * A player asked again for a story, or an item made usable, in the same chat is waited for once,
 * by their latest confirmation: the earlier was left, or cancelled (`Operazione annullata.`, which
 * replies to nothing, so names no one), and its text is not the one made [M: of the season's 60
 * stories, the oldest alone credited 2 to another player than the one confirmed seconds before,
 * and gave 6 a text their player had left; docs/game-bots.md §5.13].
 */
export class GenerationWatch {
  private waiting: Waiting[];

  /** `kept`: the confirmations waiting at its last stop (`kept()`). */
  constructor(kept: readonly Waiting[] = []) {
    this.waiting = [...kept];
  }

  /** The confirmations waiting, to keep across a restart. */
  kept(): Waiting[] {
    return [...this.waiting];
  }

  /**
   * A confirmation of `who`'s (the one whose command it replies to; a `player` of `''`, not the
   * owner's, is one not known), at `t`.
   */
  asked(
    m: { chat: string; text: string; id?: string | undefined; replyTo?: string | undefined },
    who: { player: string; owner: boolean },
    t: number
  ): boolean {
    const asked = parseGenerationAsked(m.text);
    if (asked === undefined) return false;
    this.waiting = this.waiting.filter((w) => t - w.t <= GENERATION_WAIT_MS);
    const { chat, id = null, replyTo = null } = m;
    const unnamed = asked.kind === 'story' || asked.kind === 'utility';
    // Two of players not known may be of two players: neither replaces the other.
    if (unnamed && (who.owner || who.player !== '')) {
      const theirs = (w: Waiting): boolean =>
        w.chat === chat &&
        w.kind === asked.kind &&
        w.player === who.player &&
        w.owner === who.owner;
      // One heard after their later one: left already.
      const after = (w: Waiting): boolean =>
        compare({ chat, id, t }, { chat, id: w.message, t: w.t }) < 0;
      if (this.waiting.some((w) => theirs(w) && after(w))) return true;
      this.waiting = this.waiting.filter((w) => !theirs(w));
    }
    this.waiting.push({ ...asked, chat, message: id, command: replyTo, ...who, t });
    return true;
  }

  /** A confirmation edited at `t`, its buttons gone: pressed. Whether one waiting is. */
  pressed(m: { chat: string; id?: string | undefined }, t: number): boolean {
    const w = this.waiting.find((x) => x.chat === m.chat && x.message === (m.id ?? null));
    if (w === undefined || w.message === null || w.pressed !== undefined) return false;
    this.waiting = this.waiting.map((x) => (x === w ? { ...w, pressed: t } : x));
    return true;
  }

  /** A message of the bot's at `t`: the outcome it is, with the confirmation it answers. */
  next(
    m: { chat: string; text: string; id?: string | undefined },
    t: number
  ): NextOutcome | undefined {
    this.waiting = this.waiting.filter((w) => t - w.t <= GENERATION_WAIT_MS);
    const made = parseGenerated(m.text);
    if (made === undefined) return undefined;
    const at = (w: Waiting) => ({ chat: w.chat, id: w.message, t: w.t });
    const could = (w: Waiting): boolean => {
      if (w.chat !== m.chat || w.kind !== made.kind) return false;
      if (compare(at(w), { chat: m.chat, id: m.id, t }) > 0) return false;
      if (made.kind === 'story' || made.kind === 'utility') return true;
      if (made.kind === 'blueprint' || made.kind === 'equipment')
        return w.name === null || (made.name !== null && w.name.startsWith(made.name));
      return w.name === made.name;
    };
    // A place, or a content, told otherwise is no reason to lose it: another's of its kind first.
    const agrees = (w: Waiting): boolean => {
      if (made.kind === 'story') return w.code === null || w.code === made.code;
      return made.script === undefined || w.what === null
        ? true
        : made.script === (w.what === SCRIPT_WHAT);
    };
    // Just pressed, in the order pressed; then not pressed, the oldest first; then pressed long ago.
    const rank = (w: Waiting): number =>
      w.pressed === undefined ? 1 : t - w.pressed <= PRESSED_MS ? 0 : 2;
    const all = this.waiting
      .filter(could)
      .sort(
        (a, b) => rank(a) - rank(b) || (a.pressed ?? 0) - (b.pressed ?? 0) || compare(at(a), at(b))
      );
    const waiting = all.find(agrees) ?? all[0];
    return waiting === undefined ? { made, sure: false } : { made, waiting, sure: agrees(waiting) };
  }

  /**
   * `next`'s outcome, its confirmation waiting no more; no one's (a `player` of `''`, not the
   * owner's), told whole all the same, if none waited.
   */
  take({ made, waiting: w }: NextOutcome): PlayerGenerated {
    if (w === undefined)
      return {
        ...made,
        player: '',
        owner: false,
        cost: 0,
        text: null,
        confirmation: null,
        what: null,
        content: null,
      };
    this.waiting = this.waiting.filter((x) => x !== w);
    // An item made usable is named by its confirmation alone (#20).
    return {
      ...made,
      name: made.name ?? (made.kind === 'utility' ? w.name : null),
      player: w.player,
      owner: w.owner,
      cost: w.cost,
      text: w.text,
      confirmation: w.message,
      what: w.what,
      content: w.content ?? null,
    };
  }

  /** A message of the bot's at `t`: the outcome it is, with the player whose confirmation waits. */
  answer(
    m: { chat: string; text: string; id?: string | undefined },
    t: number
  ): PlayerGenerated | undefined {
    const next = this.next(m, t);
    return next === undefined ? undefined : this.take(next);
  }
}

/** Each flow's command, as a player types it (`@LoreGameBot` may follow). */
export const FLOW_COMMANDS: Record<FlowKind, string> = {
  item: '/generaoggetto',
  story: '/generastoria',
  guardian: '/generaguardiano',
  season: '/generastagione',
  utility: '/generautilizzo',
  equipment: '/generaequipaggiamento',
  blueprint: '/generablueprint',
  recipe: '/generaricetta',
};

const BY_COMMAND = new Map(
  Object.entries(FLOW_COMMANDS).map(([kind, command]) => [command, kind as FlowKind])
);

/** The flow a player's message starts, if it is one of the eight commands (to the bot, or bare). */
export function flowCommandOf(text: string): FlowKind | undefined {
  const m = /^(\/\w+)(?:@(\w+))?(?:\s|$)/u.exec(text.trim());
  if (m === null || (m[2] !== undefined && m[2].toLowerCase() !== 'loregamebot')) return undefined;
  return BY_COMMAND.get((m[1] as string).toLowerCase());
}

/**
 * A step of a flow, as the bot's message tells it: a question (`prompt`), a picker edited in place
 * by its buttons (`picker`), a refusal that keeps the flow open (`retry`, `… Riprova.`), work in
 * progress (`progress`), the question before its button (`confirmation`), a refusal that ends it
 * (`refusal`), `Operazione annullata.` (`cancel`), or what it made (`outcome`).
 */
export type FlowStep =
  'prompt' | 'picker' | 'retry' | 'progress' | 'confirmation' | 'refusal' | 'cancel' | 'outcome';

/** What a message of the bot's is in a generator's flow (`generatorStepOf`). */
export interface GeneratorStep {
  /** The flow it is a step of; none for a format several flows share. */
  flow: FlowKind | null;
  /** The flows it may be a step of: `[flow]`, or those sharing it (every flow: `[]`). */
  flows: readonly FlowKind[];
  step: FlowStep;
  /** The flow is over, in the bot's eyes: a refusal that ends it, a cancel, an outcome. */
  ends: boolean;
  /** It is the flow's last message, its creation. */
  outcome: boolean;
}

/** The flood guard, the bot's answer to a command sent too soon after another: a flow never starts. */
export const FLOOD_GUARD = 'Stai calmo maschio...';

/**
 * Every format of the flows but their confirmations and outcomes (`parseGenerationAsked`,
 * `parseGenerated`, the recipe's): its flows (every flow: none named), its step, and the text it
 * matches, NFC. The older wordings this season's exports hold are here too: a backfill replays them.
 */
const STEPS: readonly (readonly [readonly FlowKind[], FlowStep, RegExp])[] = [
  // /generaricetta's ingredient picker, first: the line above it may be worded as another step is.
  [['recipe'], 'picker', PICKER],
  // Shared by every flow.
  [[], 'cancel', /^Operazione annullata\.$/u],
  [[], 'refusal', /^Non possiedi l'oggetto!$/u],
  [[], 'refusal', /^Stai calmo maschio\.\.\.$/u],
  [[], 'refusal', /^Devi avere almeno \d[\d.]* ?₭!$/u],
  [[], 'refusal', /^Devi essere almeno di livello \d+!$/u],
  // A player not registered, whatever the command (the season before's exports).
  [[], 'refusal', /^Non sei registrato! /u],
  // Shared by some.
  [
    ['item', 'guardian', 'season', 'equipment', 'recipe'],
    'retry',
    /^La lunghezza del nome dev'essere superiore a \d+ caratteri e inferiore a \d+! Riprova\.$/u,
  ],
  [['guardian', 'season'], 'retry', /^Non puoi usare emoji nel nome! Riprova\.$/u],
  [['guardian', 'season'], 'retry', /^Manda solo emoji! Riprova\.$/u],
  [['guardian', 'season'], 'retry', /^Manda un'immagine valida!$/u],
  [['utility', 'blueprint'], 'retry', /^Troppi oggetti trovati con quel nome \(/u],
  // The season picker, its page line and its one-line form older (`/generaoggetto`, `/generastoria`).
  [
    ['item', 'story'],
    'picker',
    /^Seleziona una stagione\.[\n ]Attualmente selezionata: .+?\.?(?:\nPagina \d+\/\d+)?$/su,
  ],
  [['item', 'story'], 'retry', /^Usa i bottoni qui sopra per selezionare la stagione\.$/u],
  // /generaoggetto
  [['item'], 'prompt', /^Inserisci il nome dell'oggetto\.$/u],
  [['item'], 'refusal', /^Non puoi generare oggetti in questa stagione!$/u],
  [['item'], 'refusal', /^L'oggetto esiste già!$/u],
  [['item'], 'retry', /^Manda il nome dell'oggetto!$/u],
  // /generastoria
  [['story'], 'prompt', /^Inserisci il testo della storia\.$/u],
  [
    ['story'],
    'retry',
    /^La lunghezza della storia dev'essere superiore a \d+ caratteri e inferiore a \d+! Riprova\.$/u,
  ],
  [
    ['story'],
    'prompt',
    /^Vuoi aggiungere un'immagine alla storia\? Manda una foto \(max \d+ ?MB\)\.$/u,
  ],
  [['story'], 'retry', /^Manda una foto o tocca "Salta immagine"\.$/u],
  [['story'], 'refusal', /^Non puoi generare storie in questa stagione!$/u],
  // /generaguardiano
  [['guardian'], 'prompt', /^Inserisci il nome del guardiano senza emoji\.$/u],
  [['guardian'], 'prompt', /^Inserisci l'emoji del guardiano\.$/u],
  [['guardian'], 'prompt', /^Manda un'immagine per il guardiano \(massimo \d+ ?MB\)\.$/u],
  [['guardian'], 'retry', /^Manda il nome del guardiano!$/u],
  [['guardian'], 'refusal', /^Non puoi generare un guardiano per questa fazione!$/u],
  // /generastagione
  [['season'], 'prompt', /^Inserisci il nome della stagione senza emoji\.$/u],
  [['season'], 'prompt', /^Inserisci l'emoji della stagione\.$/u],
  [['season'], 'prompt', /^Manda un'immagine per la stagione \(massimo \d+ ?MB\)\.$/u],
  [['season'], 'refusal', /^Puoi generare una nuova stagione solo da \[[A-Z]+\d+\]!$/u],
  [['season'], 'refusal', /^Non puoi generare una stagione per questa fazione!$/u],
  // /generautilizzo; its older wordings (`da te creato`; scripts alone, then audio too).
  [
    ['utility'],
    'prompt',
    /^Inserisci il nome dell'oggetto (?:da te creato )?che vuoi rendere usabile\.$/u,
  ],
  [
    ['utility'],
    'retry',
    /^Non è stato trovato nessun oggetto non usabile (?:da te creato )?con questo nome\. Riprova\.$/u,
  ],
  [
    ['utility'],
    'prompt',
    /^Manda (?:un messaggio, una foto, un file audio o dello|il file audio o dello|il file dello) script TypeScript\. Verrà fatta una prova di esecuzione senza argomenti(?: solo per gli script)?\.$/u,
  ],
  [['utility'], 'retry', /^Manda il file dello script in formato \.ts(?: o un file audio)?!$/u],
  [['utility'], 'progress', /^Elaborazione del file in corso\.\.\.$/u],
  [
    ['utility'],
    'progress',
    /^Script compilato con successo! Di seguito il risultato di esecuzione/u,
  ],
  [['utility'], 'retry', /^Errore durante la compilazione dello script, riprova: /u],
  [
    ['utility'],
    'retry',
    /^Il file supera la dimensione massima (?:di caricamento )?di \d+ ?MB! Riprova\.$/u,
  ],
  // /generaequipaggiamento
  [['equipment'], 'prompt', /^Inserisci il nome dell'equipaggiamento\.$/u],
  // /generablueprint
  [['blueprint'], 'prompt', /^Inserisci il nome dell'equipaggiamento assemblato da duplicare\.$/u],
  [
    ['blueprint'],
    'retry',
    /^Non hai nessun oggetto con questo nome nel tuo inventario\. Riprova\.$/u,
  ],
  [['blueprint'], 'retry', /^L'oggetto non è equipaggiabile! Riprova\.$/u],
  // /generaricetta: its ingredient picker, confirmed.
  [['recipe'], 'picker', /^Ingredienti confermati \(\d+\/\d+\)\.$/u],
  // Its filter menus (`Filtra livello 🔍`), edits of the picker: the categories, then a category's
  // filters, by its label (a ladder, `Il Bene 😇`, or `Creabili [L<n>] ⚒️`), a line ending in its
  // emoji, with a page line or not.
  [['recipe'], 'picker', /^Filtra ingredienti\n\nScegli una categoria:$/u],
  [
    ['recipe'],
    'picker',
    /^\p{Lu}[^\n]* (?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|️|‍)+\n\nScegli un filtro:(?:\nPagina \d+\/\d+)?$/u,
  ],
  [['recipe'], 'retry', /^Usa i bottoni qui sopra per selezionare gli ingredienti\.$/u],
  [['recipe'], 'prompt', /^Inserisci il nome dell'oggetto che verrà creato\.$/u],
  [['recipe'], 'prompt', /^Inserisci il nome della ricetta\.$/u],
  [['recipe'], 'retry', /^Manda il nome della ricetta!$/u],
  [['recipe'], 'prompt', /^Inserisci la descrizione della ricetta\.$/u],
  [
    ['recipe'],
    'retry',
    /^La lunghezza della descrizione dev'essere tra \d+ e \d+ caratteri! Riprova\.$/u,
  ],
];

/** A recipe's preview, its confirmation: its `/ricetta` line, its card, its cost, any text after. */
const RECIPE_CARD =
  /^\/ricetta [\s\S]+?\n\n@\S+, prendi in mano:\n[\s\S]*\nCosto: [\d.]+ ?₭(?:\n[\s\S]*)?$/u;
/** A recipe created, its outcome. */
const RECIPE_CREATED =
  /^La tua idea si materializza\.\.\. hai creato la ricetta .+! Hai consumato/su;

const stepOf = (flows: readonly FlowKind[], step: FlowStep): GeneratorStep => ({
  flow: flows.length === 1 ? (flows[0] as FlowKind) : null,
  flows,
  step,
  ends: step === 'refusal' || step === 'cancel' || step === 'outcome',
  outcome: step === 'outcome',
});

/**
 * The step of a generator's flow a message of the bot's is (docs/game-bots.md §5.13, #27), if one:
 * every template of the season's exports and of the live runs, each picker's states (its pages, the
 * place or ingredients selected, its filter, the picker left without buttons at its confirmation),
 * the older wordings. Its text NFC first (`lo script`'s confirmations write `può` with a combining
 * accent). Pure.
 */
export function generatorStepOf(message: string | { text: string }): GeneratorStep | undefined {
  const text = (typeof message === 'string' ? message : message.text).normalize('NFC').trim();
  for (const [flows, step, re] of STEPS) if (re.test(text)) return stepOf(flows, step);
  const asked = parseGenerationAsked(text);
  if (asked !== undefined) return stepOf([asked.kind], 'confirmation');
  if (RECIPE_CARD.test(text)) return stepOf(['recipe'], 'confirmation');
  const made = parseGenerated(text);
  if (made !== undefined) return stepOf([made.kind], 'outcome');
  if (RECIPE_CREATED.test(text)) return stepOf(['recipe'], 'outcome');
  return undefined;
}

/**
 * What a message of the bot's is in a `/generautilizzo` flow, as far as its content goes: the item's
 * `name` asked (or asked again), its `content` asked (or asked again), `work` on a file, a script's
 * trial `run`, or the `confirmation`; none for anything else.
 */
export type UtilityAsk = 'name' | 'content' | 'work' | 'run' | 'confirmation';
export function utilityAskOf(text: string): UtilityAsk | undefined {
  const step = generatorStepOf(text);
  if (step?.flows.includes('utility') !== true) return undefined;
  const said = text.trim();
  if (step.step === 'confirmation') return 'confirmation';
  if (step.step === 'progress') return said.startsWith('Script compilato') ? 'run' : 'work';
  if (step.step !== 'prompt' && step.step !== 'retry') return undefined;
  return /^(?:Manda|Errore|Il file) /u.test(said) ? 'content' : 'name';
}

/** The command that uses an item, `/usa <item>` (§5.13), as its first word. */
export const USE_COMMAND = '/usa';

/** The moving box (`/usa`), as an inventory names it: consumed, its contents gained [M]. */
export const BOX = 'uno scatolone da trasloco 📦';

/** The box opened, if `raw` is its answer: whose, and what it held. */
export function parseBox(
  raw: string
): { player: string; found: Omit<Listed, 'qty'>[] } | undefined {
  const lines = raw.normalize('NFC').trim().split('\n');
  const head = /^(\w+), apri lo scatolone 📦 e trovi:$/u.exec(lines[0] ?? '');
  if (head === null) return undefined;
  const found: Omit<Listed, 'qty'>[] = [];
  const pattern = new RegExp(String.raw`^${ITEM}$`, 'su');
  // An item from its "> " to the line that ends in its rarity and tags: a name may run over lines.
  let name: string[] | undefined;
  for (const l of lines.slice(1)) {
    if (name === undefined) {
      if (!l.startsWith('> ')) return undefined;
      name = [l.slice(2)];
    } else name.push(l);
    const m = pattern.exec(name.join('\n').trim());
    if (m === null) continue;
    found.push(itemOf(m, 1));
    name = undefined;
  }
  if (name !== undefined) return undefined;
  return found.length === 0 ? undefined : { player: head[1] as string, found };
}
