/**
 * What the event log tells of this season's creations that the state may lack (docs/game-bots.md
 * §6.4): read once, at the start after the migration that leaves `CREATIONS_BACKFILL`
 * (src/plugins/loregame-state.ts), and handed to the reducer as one event, which fills what is
 * missing alone (`reduceCreatedFacts`). Pure.
 *
 * - **A recipe:** its level, its ingredients and what it gives, as its creation told them.
 * - **Equipment** a generator assembled or copied: its level range, for its player.
 * - **An item made usable:** the message that held its content.
 * - **A guardian:** the place it was made at, where its player stood, told only when the sightings of
 *   them next before and next after it, each within `SIGHTING_MS`, are of the same place: the log
 *   holds no move made where the account does not read.
 *
 * **What a confirmation published as `unread` tells** (`recoveredIn`), read now by the templates: the
 * author of a creation kept without one, and what a recipe takes and gives. Looked for at any start
 * whose state holds such a creation not looked for before.
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { type Creation, type Creations } from '#src/creations.ts';
import { contentSchema, FLOW_KINDS, type FlowKind, parseGenerationAsked } from '#src/generators.ts';
import { compare } from '#src/order.ts';
import { keyOfRef, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';
import { GENERATED_EVENT } from '#src/plugins/loregame.ts';
import { parseRecipePreview, type RecipePreview } from '#src/recipes.ts';

/** How long before its outcome the confirmation that tells a creation's author may be. */
export const CONFIRMED_MS = 2 * 60_000;

/** How far from a guardian's creation the sightings that tell its place may be. */
export const SIGHTING_MS = 24 * 60 * 60_000;

const item = z.object({ item: z.string(), rarity: z.string(), tags: z.array(z.string()) });
const level = z.object({ low: z.number(), high: z.number() });
/** What the reducer's event says: each fact with the creation it is of, by its id. */
export const createdFactsSchema = z.looseObject({
  recipes: z.array(
    z.object({
      name: z.string(),
      creation: z.string(),
      code: z.string().nullable(),
      ingredients: z.array(item),
      gives: z.string().nullable(),
      text: z.string().nullable().optional(),
      at: z.string(),
    })
  ),
  authors: z
    .array(
      z.object({ creation: z.string(), player: playerRefSchema.nullable(), owner: z.boolean() })
    )
    .optional(),
  equipment: z.array(
    z.object({
      player: playerRefSchema.nullable(),
      owner: z.boolean(),
      item: z.string(),
      rarity: z.string(),
      level,
    })
  ),
  guardians: z.array(z.object({ creation: z.string(), place: z.string() })),
  contents: z.array(z.object({ creation: z.string(), content: contentSchema })),
});
export type CreatedFacts = Pick<
  z.infer<typeof createdFactsSchema>,
  'recipes' | 'equipment' | 'guardians' | 'contents' | 'authors'
>;

/** A generator's event, as far as the facts go. */
const generated = z.looseObject({
  chat: z.string(),
  player: playerRefSchema.nullable(),
  owner: z.boolean(),
  kind: z.string(),
  name: z.string().nullable(),
  code: z.string().nullable(),
  gained: item.extend({ level: level.nullable() }).nullable(),
  used: z.array(item).optional(),
  content: contentSchema.nullable().optional(),
  answer: z.string().nullable(),
});

/** Whose an event is, to tell two players apart: the owner's by that alone. */
const whoOf = (e: BusEvent): string =>
  e['owner'] === true ? 'owner' : JSON.stringify(e['player'] ?? null);

/**
 * The facts the log's `entries` tell, in any order; `placeOf` gives the place an event sights its
 * player at, by its code. A recipe or a guardian whose outcome's message is not known is left out.
 */
export function createdFactsIn(
  entries: readonly BusEvent[],
  placeOf: (e: BusEvent) => string | undefined
): CreatedFacts {
  const facts: CreatedFacts = { recipes: [], equipment: [], guardians: [], contents: [] };
  const inOrder = [...entries].sort((a, b) => a.t - b.t);
  const seen = new Map<string, { t: number; place: string }[]>();
  for (const e of inOrder) {
    const place = placeOf(e);
    if (place === undefined) continue;
    const who = whoOf(e);
    const list = seen.get(who);
    if (list === undefined) seen.set(who, [{ t: e.t, place }]);
    else list.push({ t: e.t, place });
  }
  for (const e of inOrder) {
    if (e.type !== GENERATED_EVENT) continue;
    const g = generated.safeParse(e);
    if (!g.success) continue;
    const { kind, name, code, gained, used, chat, answer, player, owner } = g.data;
    const creation = answer === null ? null : `${chat}/${answer}`;
    if (kind === 'recipe' && name !== null && creation !== null)
      facts.recipes.push({
        name,
        creation,
        code,
        ingredients: used ?? [],
        gives: gained?.item ?? null,
        at: new Date(e.t).toISOString(),
      });
    if ((kind === 'equipment' || kind === 'blueprint') && gained?.level != null)
      facts.equipment.push({
        player,
        owner,
        item: gained.item,
        rarity: gained.rarity,
        level: gained.level,
      });
    if (g.data.content != null && creation !== null)
      facts.contents.push({ creation, content: g.data.content });
    if (kind !== 'guardian' || creation === null) continue;
    const near = (seen.get(whoOf(e)) ?? []).filter((x) => Math.abs(x.t - e.t) <= SIGHTING_MS);
    const before = near.findLast((x) => x.t <= e.t);
    const after = near.find((x) => x.t > e.t);
    if (before !== undefined && before.place === after?.place)
      facts.guardians.push({ creation, place: before.place });
  }
  // The latest a generator gave a player of an item is the one that fits its holding.
  facts.equipment.reverse();
  return facts;
}

/** The kinds whose confirmation and outcome both name what is made: a proof of whose it is. */
const NAMED: ReadonlySet<FlowKind> = new Set(
  FLOW_KINDS.filter((k) => k !== 'story' && k !== 'utility')
);

/** The creations heard that lack an author, or a recipe what it gives: each may be recovered. */
export const lackingIn = (all: Creations): [string, Creation][] =>
  Object.entries(all).filter(
    ([, c]) =>
      c.chat !== null &&
      c.message !== null &&
      ((NAMED.has(c.kind) && c.author.player === null && c.author.via === 'seen') ||
        (c.kind === 'recipe' && c.gives == null))
  );

/** An answer in a flow in no format known when it came, as far as it tells of a creation. */
const unreadSchema = z.looseObject({
  chat: z.string(),
  message: z.string().nullable(),
  step: z.literal('unread'),
  text: z.string(),
  player: playerRefSchema.nullable(),
  owner: z.boolean(),
  among: z.array(z.object({ player: playerRefSchema.nullable(), owner: z.boolean() })).optional(),
});

/** What `text` confirms, if a confirmation: its kind and name, and a recipe's preview. */
function confirmedIn(
  text: string
): { kind: FlowKind; name: string | null; preview?: RecipePreview } | undefined {
  const preview = parseRecipePreview(text);
  return preview === undefined
    ? parseGenerationAsked(text)
    : { kind: 'recipe', name: preview.name, preview };
}

/**
 * What the refusals `entries` of the log published as `unread` tell of the creations `lacking`
 * (`lackingIn`), now that they are read: a confirmation of the same chat, sent before the outcome and
 * at most `CONFIRMED_MS`, that names it. Its author where one player alone could be it.
 */
export function recoveredIn(
  entries: readonly BusEvent[],
  lacking: readonly [string, Creation][]
): Pick<CreatedFacts, 'recipes'> & { authors: NonNullable<CreatedFacts['authors']> } {
  const confirmations = entries.flatMap((e) => {
    const u = unreadSchema.safeParse(e);
    const asked = u.success ? confirmedIn(u.data.text) : undefined;
    return !u.success || asked == null || asked.name === null
      ? []
      : [{ ...u.data, ...asked, name: asked.name, t: e.t }];
  });
  const facts: ReturnType<typeof recoveredIn> = { recipes: [], authors: [] };
  for (const [creation, c] of lacking) {
    const t = Date.parse(c.at);
    const made = { chat: c.chat ?? '', id: c.message, t };
    // Equipment's confirmation says more after its name.
    const more = c.kind === 'equipment' || c.kind === 'blueprint';
    const its = confirmations.filter(
      (x) =>
        x.kind === c.kind &&
        x.chat === c.chat &&
        Math.abs(t - x.t) <= CONFIRMED_MS &&
        compare({ chat: x.chat, id: x.message, t: x.t }, made) < 0 &&
        c.name !== null &&
        (x.name === c.name || (more && x.name.startsWith(`${c.name} `)))
    );
    const whose = new Map<string, { player: PlayerRef | null; owner: boolean }>();
    for (const x of its)
      for (const { player, owner } of x.among ?? [x])
        whose.set(owner ? 'owner' : player === null ? '' : `of ${keyOfRef(player)}`, {
          player,
          owner,
        });
    const [one] = [...whose];
    if (c.author.player === null && c.author.via === 'seen' && whose.size === 1 && one?.[0] !== '')
      facts.authors.push({ creation, ...(one as NonNullable<typeof one>)[1] });
    const preview = its.sort((a, b) => a.t - b.t).findLast((x) => x.preview !== undefined)?.preview;
    if (preview === undefined || c.gives != null) continue;
    facts.recipes.push({
      name: preview.name,
      creation,
      code: preview.made.rarity,
      ingredients: preview.used.map(({ item, rarity, tags }) => ({ item, rarity, tags })),
      gives: preview.made.item,
      text: preview.story,
      at: c.at,
    });
  }
  return facts;
}
