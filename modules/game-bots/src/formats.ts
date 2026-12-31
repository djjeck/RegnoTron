/**
 * Whether a message of @LoreGameBot's is of a format the `loregame` parser reads, whatever it makes
 * of it: one it reads and gives to no one (an answer whose command it never heard) is known all the
 * same. Pure. What tells an answer in a generator's flow in words not seen before (docs/game-bots.md
 * §5.13) from the bot's other messages.
 */
import { parseAccumulo } from '#src/accumulo.ts';
import { parseEquip } from '#src/equipment.ts';
import { generatorStepOf, parseBox } from '#src/generators.ts';
import { parseGift, parseReceived } from '#src/gifts.ts';
import { parsePicker } from '#src/ingredients.ts';
import { parseInventory } from '#src/inventory.ts';
import { parseMarket } from '#src/market.ts';
import { parseNeutrality, parseTravel, placeRequirements } from '#src/places.ts';
import { parseProfile } from '#src/profile.ts';
import { parseRecipeMade, parseRecipeNeeds, parseRecipes } from '#src/recipes.ts';
import { parseLoreGameBot, splitLevelUp } from '#src/replies.ts';
import { parseConfirm, parseShop } from '#src/shop.ts';
import { parseSkillMenu } from '#src/skills.ts';
import { parseTraining } from '#src/training.ts';

const READS: readonly ((text: string) => unknown)[] = [
  generatorStepOf,
  parseAccumulo,
  parseTraining,
  parseMarket,
  parseGift,
  parseReceived,
  parseProfile,
  parseSkillMenu,
  parseEquip,
  parseInventory,
  parseShop,
  parseConfirm,
  parseBox,
  parseRecipes,
  parseRecipeNeeds,
  parseRecipeMade,
  parseNeutrality,
  parseTravel,
  (text) => splitLevelUp(text).levelUp,
  (text) => placeRequirements(text)[0],
];

/** Whether the bot's message `m` is of a format the parser reads. */
export const isKnownFormat = (m: {
  text: string;
  buttons?: Parameters<typeof parsePicker>[1];
}): boolean =>
  READS.some((read) => read(m.text) !== undefined) ||
  parsePicker(m.text, m.buttons) !== undefined ||
  parseLoreGameBot(m.text).kind !== 'unknown';
