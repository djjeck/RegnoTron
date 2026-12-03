/**
 * The items' rarities, classified (docs/game-bots.md §6.6). Pure.
 *
 * An item's rarity is a ladder's step for a faction's item (`B<n>`, `M<n>`, `N<n>`: the places'
 * ladders, src/places.ts) or a craft's level (`L<n>`, a recipe's product); any other is a **special
 * item**'s: `X` (a generator, `[X] [generatore]`), `R+`, a letter alone, or none told. The state
 * itself does not use it: an item is discovered by its first owner whatever its rarity (§6.6).
 *
 * Stable: other repositories import it (`@regnotron/game-bots/rarity.ts`) as their own rule of the
 * items a ladder or a craft gives.
 */

/** A ladder's or a craft's rarity: `B`, `M`, `N` or `L` and a step, exactly. */
const LADDER_OR_CRAFT = /^[BMNL]\d+$/u;

/**
 * Whether an item of `rarity` is special: its rarity neither a faction's ladder step (`B<n>`,
 * `M<n>`, `N<n>`) nor a craft's (`L<n>`), none or empty included.
 */
export function isSpecialRarity(rarity: string | null | undefined): boolean {
  return rarity === null || rarity === undefined || !LADDER_OR_CRAFT.test(rarity);
}
