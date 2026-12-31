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
 */
import { type BusEvent } from '@megabottron1999/core';
import { z } from 'zod';
import { contentSchema } from '#src/generators.ts';
import { playerRefSchema } from '#src/player-ref.ts';
import { GENERATED_EVENT } from '#src/plugins/loregame.ts';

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
      at: z.string(),
    })
  ),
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
  'recipes' | 'equipment' | 'guardians' | 'contents'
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
