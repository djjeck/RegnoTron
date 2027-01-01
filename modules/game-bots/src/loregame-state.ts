/**
 * The owner's state at @LoreGameBot, as the `loregame-state` plugin keeps it: its schema (the
 * sections the node's panel draws), the state a fresh instance starts from, the events it applies,
 * the reducer, and the freshness each event gives. Pure logic only (the shell's `statePlugin`,
 * docs/bot-os-api.md §5, does the rest).
 *
 * It reads `loregame.turn`, the owner's turns the `loregame` parser publishes (`src/replies.ts`
 * says what an outcome holds). So far:
 *
 * - **The inventory**, an estimate, since nothing here lists it yet (`/zaino` is paginated and
 *   comes later): what a turn gains adds to it, with the count (`2x`), and so does each item a
 *   level-up of the owner's gives (`loregame.levelUp`, whatever brought it). A holding is `exact: false` until a whole listing says
 *   otherwise. What a turn can take away or move (a `/usa`, a `/dai`) is not read yet, so a count
 *   only ever rises, and is a floor, not the truth.
 * - **A turn cut off** at Telegram's limit (`truncated`) may have gained an item the reply lost: it
 *   changes no count, and marks the inventory `uncertain`.
 *
 * - **The bans**, of every player the parser heard of, the owner's and the group's (src/bans.ts):
 *   `loregame.ban` sets a player's ban with when it ends (`until`; none if the bot does not say),
 *   `loregame.unban` ends it (the bot served them again: it lifts bans early), and one past its end
 *   is dropped at the next event, by that event's time. The state keeps who is banned, not a
 *   history. A ban is the account's, whatever the command: the owner's holds the readiness.
 *
 * - **The accumulo** (src/accumulo.ts): the turns taken since it was last emptied, counted here
 *   (`count`), against what the bot says of it: the line a turn carries while it is full, and its
 *   answer to `/accumulo` (`loregame.accumulo`: the bot's own counter, a use, "already ready"). The
 *   count is an estimate, `exact` once the bot's counter or a use has set it; **`ready` is the
 *   bot's word alone**, never the count's. Where the two disagree the state keeps `drift`, and
 *   announces it: the bot's counter is not our count, a full accumulo is announced before (or
 *   not when) we count it so, or it stops being full without a use seen. The bot's word wins.
 *
 * - **The training** (src/training.ts): the owner's success in any chat (`loregame.training`, and
 *   `loregame.answer` where the shell's parser pairs it, in the group too: the two start the same
 *   cooldown) starts its cooldown in the readiness. Every player's
 *   trainings are kept with the players (§6.1 of docs/game-bots.md).
 *
 * - **Levels and XP** (§5.4, §6.1): a level-up is an event of its own (`loregame.levelUp`), whatever
 *   brought it: it sets a player's level, opens their accumulo at its level, and gives the owner its
 *   items. The XP the account sees a player gain (the "+N" of a fight won, of a training) is
 *   counted, and each level-up records how much was seen since the last one: the ground for
 *   expecting the next, once the profile tells the thresholds.
 *
 * - **The owner's readiness** (MegaBotTron1999's bot-os.md D141): when each of the bot's commands
 *   may be played, which a shell player asks before each, in the section `readiness` the shell's
 *   `ReadinessModel` (`LORE_READINESS`) reduces from the parser's events, with the accumulo's
 *   mechanics (src/accumulo.ts); and the facts this state knows besides, folded in by
 *   `foldReadiness`: the owner's ban holds every command until it ends, and the bot's answer to the
 *   owner's `/accumulo` in any chat (`loregame.accumulo`, beside the shell's `loregame.answer` for
 *   the same message, in the group too: the two agree, a use the success
 *   in both, and the fold takes both as one) uses it (a use: the turn's rest ended) or withdraws its unlock (not full, or under the level):
 *   never a time, only the bot's line on a turn unlocks it again; any player's shop listing uses
 *   `/negozio`, ready again at midnight in Italy (`resetsAt`); and the bot `down` holds every
 *   command until its health moves on. And a rule of the game's over the shell's readiness
 *   (`LoreReadinessModel`): `/accumulo` is legal only while the turn rests, which is when the bot
 *   takes it.
 *
 * - **The bots** (`bots`, docs/game-bots.md §6.3): the bot accounts the game names, by id, with
 *   the usernames the state may know each by (`loregame.bot`, the node's from the people
 *   directory). A bot is no player: each step applies its event as for anyone, then nothing is kept
 *   of a bot it names, nor of one just learned (`withoutBot`), so a gift to one moves the giver's
 *   side alone, and what its profile, inventory, shop or recipes showed stays for the catalogue,
 *   the places, the recipes and the bestiary, credited to no one.
 *
 * - **Item names** (`names`, docs/game-bots.md §6.10, src/item-names.ts): the pairs of names that may
 *   be one item's, renamed by hand: raised as the catalogue grows, told apart by the bot's own
 *   words, and answered by the owner (`loregame.names`, the node's). Every record is kept under the
 *   name it was seen with, so the reducer asks the links only where a name is compared with one
 *   kept (an item equipped, a recipe's ingredients, a whole listing, a `/usa`'s text, an amendment);
 *   and an inventory keeps aside what its counts alone cannot tell of a paired name (`aside`).
 *   What reads the state reads it with the links applied (`linked`, src/linked.ts).
 *
 * - **The looks at the ingredient menu** (`looks`, docs/game-bots.md §6.11, src/looks.ts): the items a
 *   complete look did not list, each a question the owner answers (`loregame.missing`, the node's,
 *   of one or of several at once), and what the latest at each rarity did list; absent until a page of
 *   the menu is seen.
 *
 * Any other outcome (a "too soon", a fight lost, the item lost) changes nothing: the state records
 * facts, and the parser has already read the reply. An item or a player may be named anything
 * (players write them), `__proto__` included, so both are read and written as own properties.
 */
import { type BusEvent } from '@megabottron1999/core';
import {
  type Readiness,
  ReadinessModel,
  type ReadinessState,
} from '@megabottron1999/turns/readiness.ts';
import { type Announcement, type Mark } from '@megabottron1999/turns/state-plugin.ts';
import { z } from 'zod';
import { ACCUMULO, ACCUMULO_MAX, ACCUMULO_MECHANICS } from '#src/accumulo.ts';
import { createdFactsSchema } from '#src/backfill.ts';
import {
  type Bestiary,
  BESTIARY_EVENT,
  bestiaryEventSchema,
  bestiarySchema,
  bestiarySince,
  forwardedGuardianOf,
  guardianSightingOf,
  guardiansOf,
  type GuardianView,
  withForwardedGuardian,
  withGuardianMedia,
  withSighting,
} from '#src/bestiary.ts';
import { type Companies, type Company, companyOf, idOf, paged, quoted } from '#src/companies.ts';
import { savedAtFirst, savedSchema, seekingAtFirst, seekingSchema } from '#src/contents.ts';
import {
  amended,
  corrected,
  correctionSchema,
  type Creation,
  CREATION_KINDS,
  type Creations,
  creationSchema,
  doubted,
  findCreation,
  ITEM_KINDS,
  linkedAuthors,
  madeSince,
  ordered,
  SAME_WITHIN_MS,
  withAuthors,
  withContent,
  withCreation,
  withCreationMedia,
  withFound,
  withOtherKept,
  withRetold,
  withSaved,
  withSeeking,
} from '#src/creations.ts';
import {
  type Discoveries,
  type DiscoveriesFilter,
  discoveriesOf,
  discoveriesSchema,
  type DiscoveryVia,
  type DiscoveryView,
  foundSince,
  initialDiscoveries,
  type ItemOwnership,
  linkedDiscoverers,
  withDiscoverers,
  withGroupsKnown,
  withItemsFound,
  withRecipeFound,
} from '#src/discoveries.ts';
import { contentSchema, FLOW_KINDS, GENERATORS, soughtSchema } from '#src/generators.ts';
import { HEALTH_STATES } from '#src/health.ts';
import { filteredBy } from '#src/ingredients.ts';
import {
  answerRefused,
  brokenBy,
  initialItemNames,
  isPaired,
  type ItemNames,
  itemNamesSchema,
  type ItemPair,
  type ItemPairView,
  lookSchema,
  type Made,
  type Making,
  nameAnswerSchema,
  type NamesAnswered,
  pairOf,
  type Presence,
  saysOf,
  type Stated,
  withAnswer,
  withForwardedMade,
  withJoined,
  withMade,
  withRaised,
  withStated,
} from '#src/item-names.ts';
import {
  itemMediaOf,
  itemPicturesOf,
  itemPicturesSchema,
  type ItemPicturesView,
  linkedItemPictures,
  USABLE_TAG,
  withItemPicture,
  withPicturePlayers,
  withUse,
} from '#src/item-pictures.ts';
import { keptByState } from '#src/kept.ts';
import {
  joinedForGood,
  joinedInventory,
  linked,
  type Links,
  nameLinksOf,
  nameNow,
  statsNow,
} from '#src/linked.ts';
import {
  type Asked,
  CANDIDATES,
  coverageOf,
  foundAs,
  initialLooks,
  isExplained,
  isUnasked,
  likeness,
  type Look,
  type LookFound,
  type Looks,
  looksSchema,
  type MenuLooks,
  type Missing,
  type MissingAnswered,
  type MissingFact,
  missingFactSchema,
  type MissingItem,
  presenceOf,
  type Said,
  sameLook,
  type SeenPage,
  type UnknownLabel,
  withLook,
  withMissingAnswer,
  withoutFound,
  withPage,
} from '#src/looks.ts';
import { initialSchedule, type Point, scheduled, type Via } from '#src/market.ts';
import {
  MEDIA_EVENT,
  type MediaEntry,
  mediaEntrySchema,
  mediaEventSchema,
  profileShows,
  withMedia,
} from '#src/media.ts';
import {
  ladderOf,
  NEUTRAL_EFFECT,
  NEUTRAL_MS,
  NEUTRAL_TICKET,
  REQUIREMENTS_COMMANDS,
} from '#src/places.ts';
import {
  isId,
  isUsername,
  keyOfRef,
  type PlayerRef,
  playerRefSchema,
  refOfKey,
} from '#src/player-ref.ts';
import {
  ACCUMULO_EVENT,
  BAN_EVENT,
  CASHOUT_EVENT,
  COMPANY_EVENT,
  CONTENT_EVENT,
  EQUIPMENT_EVENT,
  FLOW_EVENT,
  FLOW_REFUSED_EVENT,
  GENERATED_EVENT,
  GIFT_EVENT,
  HEALTH_EVENT,
  INGREDIENTS_EVENT,
  INVENTORY_EVENT,
  INVEST_EVENT,
  INVESTMENTS_EVENT,
  LEVEL_UP_EVENT,
  LOREGAME_PARSER,
  LOREGAME_VOCABULARY,
  MARKET_EVENT,
  NEUTRAL_EVENT,
  PLAYER_ACCUMULO_EVENT,
  PLAYER_TURN_EVENT,
  PROFILE_EVENT,
  PURCHASE_EVENT,
  RECIPE_EVENT,
  RECIPE_MADE_EVENT,
  RECIPES_EVENT,
  RENAMED_EVENT,
  REQUIREMENTS_EVENT,
  RESET_EVENT,
  SHOP_EVENT,
  SKILLS_EVENT,
  TRAINING_EVENT,
  TRAVEL_EVENT,
  UNBAN_EVENT,
  USE_PICTURE_EVENT,
  USED_EVENT,
} from '#src/plugins/loregame.ts';
import { levelForXp, xpForLevel } from '#src/profile.ts';
import {
  laterPicture,
  pictureSchema,
  type ProfilePictureView,
  profilePictureView,
  withProfileMedia,
  withProfileSeen,
} from '#src/profile-picture.ts';
import { isSpecialRarity } from '#src/rarity.ts';
import { loreRestMs, type Outcome } from '#src/replies.ts';
import { SHOP, SHOP_MECHANICS, shopDayOf } from '#src/shop.ts';
import { skillLevels } from '#src/skills.ts';
import {
  mismatches,
  move,
  placed,
  set,
  skillsBought,
  type StatDrift,
  type Stats,
  STATS_DRIFT_KEPT,
  statsOf,
} from '#src/stats.ts';
import { TRAINING, TRAINING_COOLDOWN_MIN, TRAINING_MECHANICS } from '#src/training.ts';

/** The plugin's id, and the namespace of its events (`loregame-state.changed`). */
export const LOREGAME_STATE = 'loregame-state';

/**
 * The season's start a rebuild from a history gives (#28), applied first: never published, handed
 * to the reducer by the node. It drops what came before it; a reset (`loregame.reset`) drops
 * nothing.
 */
export const SEASON_EVENT = `${LOREGAME_PARSER}.season`;

/**
 * Sightings of the exports (#19, tools/sightings-seed): each player's steps, first and last seen,
 * by their id; never published, handed to the reducer from its seed. They add to what is kept: a
 * sighting it holds already, or an earlier last, changes nothing.
 */
export const SIGHTINGS_EVENT = `${LOREGAME_PARSER}.sightings`;

/**
 * Creations of the exports (#20, tools/creations-seed): each one paired with its author by their
 * id; never published, handed to the reducer from its seed. One kept already adds nothing.
 */
export const CREATIONS_EVENT = `${LOREGAME_PARSER}.creations`;

/**
 * A creation's author amended (#20): the node's `actions.amendCreation`, handed to the reducer,
 * never published as such (`loregame-state.creationAmended` announces it).
 */
export const AMEND_EVENT = `${LOREGAME_PARSER}.amendCreation`;

/**
 * An item a creation message forwarded to another bot names, added to the catalogue: the node's
 * `actions.catalogueForwarded`, written to its own log as `FORWARDED_RECORD` and handed to the
 * reducer as this, live and from the log alike; never published.
 */
export const FORWARDED_EVENT = `${LOREGAME_PARSER}.forwarded`;

/** The dated fact of a forwarded creation in the node's own log, read back as `FORWARDED_EVENT`. */
export const FORWARDED_RECORD = `${LOREGAME_STATE}.forwarded`;

/**
 * A guardian a creation message forwarded to another bot names, added to the bestiary or given its
 * picture: the node's `actions.bestiaryForwarded`, written to its own log as
 * `GUARDIAN_FORWARDED_RECORD` and handed to the reducer as this, live and from the log alike; never
 * published.
 */
export const GUARDIAN_FORWARDED_EVENT = `${LOREGAME_PARSER}.guardianForwarded`;

/**
 * The dated fact of a forwarded guardian in the node's own log, read back as
 * `GUARDIAN_FORWARDED_EVENT`: its name, level and time, and its picture's entry (its bytes in the
 * files), if it was given one.
 */
export const GUARDIAN_FORWARDED_RECORD = `${LOREGAME_STATE}.guardianForwarded`;

/**
 * Creations told wrong, as the messages tell them (`corrections` of a seed, src/creations.ts):
 * written to the node's own log as `CORRECTED_RECORD` and handed to the reducer as this, live and
 * from the log alike, so that a rebuild makes them again; never published.
 */
export const CORRECTED_EVENT = `${LOREGAME_PARSER}.corrected`;

/** The dated fact of creations corrected in the node's own log, read back as `CORRECTED_EVENT`. */
export const CORRECTED_RECORD = `${LOREGAME_STATE}.corrected`;

/**
 * A username the state may keep alone, now known to be an id's (game-bots 0.67.0): `{ id,
 * username }`, from the people directory, handed to the reducer by the node, never published. It
 * swaps the username for the id wherever the state keeps it (`relink`). An exception to the player
 * reference's rule, as `loregame.renamed` is: it pairs the two, which is what it tells.
 */
export const IDENTIFIED_EVENT = `${LOREGAME_PARSER}.identified`;

/**
 * A bot account the game names, as the people directory knows it: `{ id, usernames }` (the
 * usernames the state may keep it by), the node's own, written to its log as `BOT_RECORD` and
 * handed to the reducer as this, live and from the log alike; never published. It pairs an id with
 * usernames, as `loregame.identified` does: that is what it tells.
 */
export const BOT_EVENT = `${LOREGAME_PARSER}.bot`;

/** The dated fact of a bot in the node's own log, read back as `BOT_EVENT`. */
export const BOT_RECORD = `${LOREGAME_STATE}.bot`;

/**
 * The owner's answer on two item names (docs/game-bots.md §6.10): the node's
 * `actions.answerItemNames`, written to its own log as `NAMES_RECORD` and handed to the reducer as
 * this, live and from the log alike; never published (`loregame-state.itemNamesAnswered` announces
 * it).
 */
export const NAMES_EVENT = `${LOREGAME_PARSER}.names`;

/** The dated fact of an answer on two item names in the node's own log, read back as `NAMES_EVENT`. */
export const NAMES_RECORD = `${LOREGAME_STATE}.names`;

/**
 * The owner's answer on an item the ingredient menu did not list (docs/game-bots.md §6.11): the
 * node's `actions.answerMissingItem`, or several at once (`answers`), its `answerMissingItems`:
 * written to its own log as one `MISSING_RECORD` and handed to the reducer as this, as `NAMES_EVENT`
 * is.
 */
export const MISSING_EVENT = `${LOREGAME_PARSER}.missing`;
/** The dated fact of an answer on an item missing, read back as `MISSING_EVENT`. */
export const MISSING_RECORD = `${LOREGAME_STATE}.missing`;

/**
 * What the event log tells of the item names (`namesInLog`): when each was last named, and what tells
 * those of a pair apart; it raises the pairs the catalogue holds that were not. Never published,
 * handed to the reducer by the node at a start.
 */
export const NAMES_LOG_EVENT = `${LOREGAME_PARSER}.namesSeen`;

/**
 * What the event log tells of the complete looks kept without what they listed (`menusInLog`).
 * Never published, handed to the reducer by the node at a start.
 */
export const MENUS_LOG_EVENT = `${LOREGAME_PARSER}.menusSeen`;

/**
 * The parser's events it applies: the owner's turns, the bans, the accumulo, the trainings, the
 * level-ups, the profiles, the skills menus and the equipment, every player's.
 */
const TURN_EVENT = `${LOREGAME_PARSER}.turn`;
/**
 * What the event log tells of the creations that the state lacks (src/backfill.ts): never
 * published, handed to the reducer by the node at its start, once. It fills what is missing alone.
 */
export const CREATED_FACTS_EVENT = `${LOREGAME_PARSER}.createdFacts`;
/**
 * What became of the bytes of a creation's content (src/contents.ts): never published, handed to
 * the reducer by the node that fetches them, or by a rebuild that keeps them.
 */
export const SAVED_EVENT = `${LOREGAME_PARSER}.saved`;
export const CONSUMES: readonly string[] = [
  TURN_EVENT,
  BAN_EVENT,
  UNBAN_EVENT,
  ACCUMULO_EVENT,
  PLAYER_TURN_EVENT,
  PLAYER_ACCUMULO_EVENT,
  TRAINING_EVENT,
  LEVEL_UP_EVENT,
  PROFILE_EVENT,
  SKILLS_EVENT,
  EQUIPMENT_EVENT,
  INVENTORY_EVENT,
  TRAVEL_EVENT,
  REQUIREMENTS_EVENT,
  GIFT_EVENT,
  RENAMED_EVENT,
  IDENTIFIED_EVENT,
  BOT_EVENT,
  SEASON_EVENT,
  RESET_EVENT,
  SIGHTINGS_EVENT,
  CREATIONS_EVENT,
  AMEND_EVENT,
  FORWARDED_EVENT,
  GUARDIAN_FORWARDED_EVENT,
  NEUTRAL_EVENT,
  MARKET_EVENT,
  INVESTMENTS_EVENT,
  INVEST_EVENT,
  CASHOUT_EVENT,
  COMPANY_EVENT,
  SHOP_EVENT,
  PURCHASE_EVENT,
  GENERATED_EVENT,
  CONTENT_EVENT,
  USED_EVENT,
  // A /usa answered with a picture (#33): the state fetches it, its reducer keeps nothing of it.
  USE_PICTURE_EVENT,
  RECIPES_EVENT,
  RECIPE_EVENT,
  RECIPE_MADE_EVENT,
  INGREDIENTS_EVENT,
  // A picture fetched: the state's own, handed to its reducer, never published (src/media.ts).
  MEDIA_EVENT,
  // The guardians a backfill found in the log (#31): the state's own, never published.
  BESTIARY_EVENT,
  HEALTH_EVENT,
  FLOW_EVENT,
  FLOW_REFUSED_EVENT,
  CREATED_FACTS_EVENT,
  SAVED_EVENT,
  CORRECTED_EVENT,
  NAMES_EVENT,
  NAMES_LOG_EVENT,
  MISSING_EVENT,
  MENUS_LOG_EVENT,
];

/**
 * The owner's readiness at @LoreGameBot (D141): the parser's vocabulary, and the accumulo's and the
 * training's mechanics, declared here, on the state's side.
 */
export class LoreReadinessModel extends ReadinessModel {
  /**
   * Each command's readiness at `now`, the shell's, with the game's rule over `/accumulo`: it is
   * legal only while the turn rests (docs/game-bots.md §5.2). The bot refuses it otherwise, "La
   * lore è già pronta!", and spends nothing: there is no rest to end.
   */
  override ready(state: ReadinessState, now: number): Record<string, Readiness> {
    const r = super.ready(state, now);
    const accumulo = r[ACCUMULO];
    if (accumulo?.ready === true && r[this.turn]?.ready === true) {
      const { since: _, ...seen } = accumulo;
      r[ACCUMULO] = { ...seen, ready: false, why: `${this.turn} is not resting: nothing to end` };
    }
    return r;
  }
}

export const LORE_READINESS = new LoreReadinessModel({
  parser: { id: LOREGAME_PARSER, ...LOREGAME_VOCABULARY },
  mechanics: {
    [ACCUMULO]: ACCUMULO_MECHANICS,
    [TRAINING]: TRAINING_MECHANICS,
    // It asks a place's name, the person's to choose: a player never plays it by default.
    [REQUIREMENTS_COMMANDS[0] as string]: { interactive: true },
    // Listed, it waits for the shop's next items, at midnight in Italy.
    [SHOP]: SHOP_MECHANICS,
  },
});

/**
 * The turn's rest ended at `t`, by a use of the accumulo: the game's rule, which no declared
 * effect carries (so that the player derives no condition from one). Pure.
 */
function endRest(r: ReadinessState, t: number): ReadinessState {
  const turn = LORE_READINESS.turn;
  const was = r.commands[turn];
  if (was?.readyAt === undefined || was.readyAt <= t) return r;
  return {
    ...r,
    commands: {
      ...r.commands,
      [turn]: { ...was, readyAt: t, why: `${was.why ?? 'held'}, cut by ${ACCUMULO}` },
    },
  };
}

/** The key of the owner's ban among the readiness's holds. */
const BAN_HOLD = 'ban';
/** The key of the bot's outage among the readiness's holds (#13). */
const DOWN_HOLD = 'down';
/** The key of the owner's generator flow among the readiness's holds (#27). */
const FLOW_HOLD = 'flow';

/**
 * The facts this state knows besides the parser's answers, folded into the owner's readiness
 * (D141, pure): the owner's ban holds every command until it ends, or until the bot serves them
 * again; the bot's answer to the owner's `/accumulo`, wherever it came, uses it or withdraws its
 * unlock ("not yet", the level gate: no time, the bot's next line unlocks it); the owner's training, wherever it
 * came, starts its cooldown (a "too soon" replies to the command, which the shell pairs); and a
 * turn of the owner's without the accumulo's line withdraws its unlock: the bot's word that it is
 * not full, whatever the state believed (a use it did not hear, a start that knew nothing). Any
 * player's shop listing uses `/negozio`: the shop is the same for everyone, so the owner's would
 * tell nothing new until its items change. While the bot is `down` (its health, §5.16) every
 * command is held, with no end: a send would only join the backlog it replays. Not while
 * `suspect` (mostly a slow bot, and a send then confirms an outage sooner) nor `catching-up` (only
 * a reply to a command sent since it spoke again ends it, so a hold would wait on other players).
 * The owner's answer to `/accumulo` or `/allenati` is often the shell's `loregame.answer` too, which
 * the shell's model reduces (in private, and in the group): the two agree,
 * and a success at one time, or a lock, twice is once.
 */
export function foldReadiness(r: ReadinessState, e: BusEvent): ReadinessState {
  if (e.type === TURN_EVENT) {
    const o = outcomeOf(e);
    // A turn says it only when whole (one cut off lost its line) and not quoting it (a story's).
    const whole = o?.place !== undefined && !(o.kind === 'nothing' && o.reason === 'truncated');
    return whole && o.accumulo === undefined ? LORE_READINESS.lock(r, ACCUMULO) : r;
  }
  if ((e.type === BAN_EVENT || e.type === UNBAN_EVENT) && e['owner'] === true) {
    const until = e['until'];
    return LORE_READINESS.hold(
      r,
      BAN_HOLD,
      e.type === UNBAN_EVENT
        ? undefined
        : {
            ...(typeof until === 'number' ? { until } : {}),
            why: 'the owner is banned',
          }
    );
  }
  // The owner in a /genera… flow: the bot would take a command as its input. No end: the flow's
  // close lifts it (#27).
  if (e.type === FLOW_EVENT && e['owner'] === true)
    return LORE_READINESS.hold(
      r,
      FLOW_HOLD,
      e['open'] === true ? { why: 'the owner is in a /genera… flow' } : undefined
    );
  if (e.type === SHOP_EVENT) return LORE_READINESS.succeed(r, SHOP, e.t);
  if (e.type === HEALTH_EVENT) {
    const state = e['state'];
    if (typeof state !== 'string' || !(HEALTH_STATES as readonly string[]).includes(state))
      return r;
    return LORE_READINESS.hold(
      r,
      DOWN_HOLD,
      state === 'down' ? { why: 'the bot is down' } : undefined
    );
  }
  if (e.type === TRAINING_EVENT)
    return e['owner'] === true && e['result'] === 'trained'
      ? LORE_READINESS.succeed(r, TRAINING, e.t)
      : r;
  if (e.type !== ACCUMULO_EVENT) return r;
  const result = e['result'];
  // A use ends the turn's rest, the game's rule.
  if (result === 'used') return endRest(LORE_READINESS.succeed(r, ACCUMULO, e.t), e.t);
  // "Already ready" is refused: there was no rest to end, nothing is spent, and the accumulo stays
  // full. It is illegal until the turn rests (`LoreReadinessModel`), so it holds nothing back here.
  // "Not yet" and the level gate withdraw its unlock, for no time: the turns it lacks come when
  // they are played, and only the bot's line on a turn, full (so at the level), unlocks it again.
  return result === 'short' || result === 'locked' ? LORE_READINESS.lock(r, ACCUMULO) : r;
}

/** The paths of the state its node's panel draws first, and its card's line. */
export const PINS = ['inventory.held', 'owner.as_of'];

const date = z.string().nullable();

const ban = z.object({
  until: date.describe('Ends (none: the bot did not say)'),
  since: z.string().describe('Told'),
});

/** The disagreements between our count and the bot's word kept, newest last. */
const DRIFT_KEPT = 10;

const driftKinds = ['count', 'early', 'late', 'lapsed', 'not_ready', 'used_early'] as const;

const drift = z.object({
  kind: z.enum(driftKinds).describe('Which signals disagree'),
  at: z.string().describe('Told'),
  counted: z.number().describe('Turns we counted'),
  said: z.number().nullable().describe("The bot's counter, if it gave one"),
  max: z.number().describe('Turns it needs: as the bot said, else the usual'),
});

const accumulo = z.object({
  as_of: date.describe('Latest change'),
  count: z.number().describe('Turns since it was last emptied'),
  exact: z.boolean().describe('Set by the bot, not only counted'),
  max: z.number().nullable().describe('Turns it needs, as the bot said'),
  ready: z.boolean().describe('Full, as the bot said'),
  used_at: date.describe('Last used'),
  locked: z.number().nullable().describe('The level it asks, while the bot refuses it'),
  drift: z.array(drift).describe('Latest disagreements'),
});

const holding = z.object({
  qty: z.number().describe('Count'),
  exact: z.boolean().describe('Exact'),
  date: date.describe('Set'),
  via: z
    .enum(['drop', 'level-up', 'listing', 'gift', 'purchase', 'generated', 'used', 'recipe'])
    .describe('By'),
  rarity: z.string().nullable().describe('Rarity'),
  tags: z.array(z.string()).describe('Tags'),
  level: z
    .object({ low: z.number(), high: z.number() })
    .nullable()
    .optional()
    .describe("An equippable item's level range, as a listing gave it"),
});

/** An inventory: its items, by name, how many are held, and when a whole listing last set it. */
const inventorySchema = z.object({
  held: z.number().describe('Items held'),
  items: z.record(z.string(), holding).describe('Items'),
  listed: date.describe('Listed whole (/zaino, every page): every item exact then'),
  aside: z
    .record(
      z.string(),
      z.object({
        told: date.describe('When the bot last said how many of it, under this name, are held'),
        owed: z.number().describe('Those lost since under this name, beyond what it had'),
      })
    )
    .optional()
    .describe(
      'Of each item whose name may be another’s too (docs/game-bots.md §6.10), what joining the two needs besides their counts; none if none'
    ),
});

/** An equipped item: its name and level range. */
const equippedSchema = z
  .object({
    item: z.string(),
    level: z.object({ low: z.number(), high: z.number() }).nullable(),
  })
  .nullable();

/** A recipe as a player's list and answers tell it (§5.14). */
const playerRecipe = z.object({
  level: z.number().nullable().describe('Its level'),
  lacking: z
    .number()
    .nullable()
    .describe('How many items they lack for it, as last told; none if not known'),
  items: z
    .array(z.string())
    .nullable()
    .describe('The items they lack, as its answer named them; none if not known'),
  starred: z
    .boolean()
    .describe('Made by them already: marked [*] in their list, or a make of theirs seen since'),
  as_of: z.string().describe('Told'),
});

/**
 * A player's generator flow open (#27, docs/game-bots.md §5.13): the bot takes their messages as its
 * input until it closes. None while closed.
 */
const flowSchema = z
  .object({
    flow: z
      .enum(FLOW_KINDS)
      .nullable()
      .describe('Its command: /generaoggetto … /generaricetta; none if not known'),
    since: z.string().describe('Opened'),
    chat: z.string().describe('Where it opened'),
  })
  .nullable();
export type FlowOpen = z.infer<typeof flowSchema>;

/** A player as the state sees them: what their turns and answers in the chats it reads say. */
const player = z.object({
  as_of: z.string().describe('Latest change'),
  high_water: z
    .object({
      step: z.number().describe('The highest step: the number of a place code (B3: 3)'),
      code: z.string().describe("The place's code, its ladder's letter included (B3)"),
      as_of: z.string().describe('When they were last seen there'),
    })
    .nullable()
    .describe(
      'Their high-water mark (#18): the highest ladder step seen at since the season began, never lower; none yet'
    ),
  steps_seen: z
    .record(
      z.string(),
      z.object({
        first: z.string().describe('When first seen there'),
        last: z.string().describe('When last seen there'),
      })
    )
    .describe(
      'Each ladder step seen at, by its place code: when first and last (the mark is drawn from it, #19)'
    ),
  game: z
    .object({
      name: z.string().nullable().describe('Their name in the game, as a fight names them'),
      level: z.number().nullable().describe('Their level, as a fight or a level-up says'),
    })
    .describe('In the game'),
  turns: z.number().describe('Turns seen'),
  unseen: z.number().describe('Turns a "too soon" told of, played where the account does not read'),
  unseen_uses: z
    .number()
    .describe('Uses of the accumulo a turn told of, coming before the rest was over'),
  double_turns: z
    .number()
    .describe('A turn within a minute of the last, which the bot answered as a turn'),
  last_turn: date.describe('Last turn seen'),
  last_command: z.string().nullable().describe('The turn command of the last turn seen'),
  rest_until: date.describe('Rests until, as their last turn or "too soon" says'),
  accumulo: accumulo.describe('Accumulo'),
  training: z
    .object({
      seen: z.number().describe('Trainings seen'),
      unseen: z
        .number()
        .describe('Trainings a "too soon" told of, played where the account does not read'),
      last: date.describe('Last training seen'),
      until: date.describe('The next one waits until, as their last training or "too soon" says'),
    })
    .describe('Training'),
  xp: z
    .object({
      seen: z.number().describe('XP seen gained, net (turns, fights, trainings)'),
      since_level: z
        .number()
        .nullable()
        .describe('XP seen since their last level-up seen (none: no level-up seen yet)'),
      level_ups: z
        .array(
          z.object({
            level: z.number().describe('The level reached'),
            at: z.string().describe('When'),
            xp: z
              .number()
              .nullable()
              .describe('XP seen since the level-up before (none: that one was not seen)'),
          })
        )
        .describe('The latest level-ups seen'),
    })
    .describe('XP'),
  profile: z
    .object({
      as_of: z.string().describe('Given'),
      company: z.string().nullable().describe('Company'),
      level: z.number().describe('Level'),
      xp: z.number().describe('XP (⚔️)'),
      progress: z.number().nullable().describe('Towards the next level (%)'),
      alignment: z.enum(['Bene', 'Male', 'Neutrale']).describe('Alignment'),
      episode: z.number().describe('Episodes: the turns they took'),
      recipes: z.number().nullable().describe('Recipes completed'),
      coins: z.number().describe('Coins (₭)'),
      obsession: z
        .object({ item: z.string(), count: z.number() })
        .nullable()
        .describe('Obsessed with'),
      equipment: z
        .object({ armour: equippedSchema, amulet: equippedSchema, weapon: equippedSchema })
        .describe('Equipped'),
      skills: z.record(z.string(), z.number()).describe('Skills, by name: their level (1–5)'),
      effects: z
        .array(z.object({ name: z.string(), until: date.describe('Ends, as the time left says') }))
        .describe('Effects'),
      titles: z.array(z.string()).describe('Titles'),
      location: z
        .object({ name: z.string(), code: z.string() })
        .nullable()
        .describe('Where they are'),
      unread: z.array(z.string()).describe('Lines the grammar could not read'),
    })
    .nullable()
    .describe('Their last profile (/info), as the bot gave it'),
  stats: z
    .record(
      z.string(),
      z.object({
        value: z.unknown(),
        exact: z.boolean().describe('Every change since the profile was seen'),
        as_of: z.string().describe('Changed'),
      })
    )
    .describe(
      'Their stats now: the last profile’s, moved by each command read since (none before a profile)'
    ),
  inventory: inventorySchema.describe(
    "Their inventory (the owner's is the state's own `inventory`, kept apart)"
  ),
  listing: z
    .object({
      chat: z.string(),
      message: z.string(),
      items: z.record(z.string(), holding),
      cut: z.boolean(),
    })
    .nullable()
    .describe('The pages of their inventory listing read so far, from its first'),
  gear: z
    .record(
      z.string(),
      z.object({
        slot: z.enum(['armour', 'amulet', 'weapon']),
        level: z.object({ low: z.number(), high: z.number() }).nullable(),
      })
    )
    .describe('Their equippable items seen, by name: the slot each goes in, and its level range'),
  investments: z
    .record(
      z.string(),
      z.object({
        invested: z.number().nullable().describe('What they have in it; none if not known'),
        entry: z.number().nullable().describe('The value it was entered at; none if not told'),
        value: z.number().nullable().describe('What it was worth, as last told'),
        as_of: z.string().describe('Told'),
      })
    )
    .describe("Their open investments, by the company's id (`market`), as last told"),
  recipes: z
    .record(z.string(), playerRecipe)
    .describe('Their recipes, by name, as their list and answers last told'),
  stats_drift: z
    .array(
      z.object({
        stat: z.string(),
        expected: z.unknown(),
        said: z.unknown(),
        at: z.string().describe('Told'),
      })
    )
    .describe('The latest stats held exactly that the next profile said otherwise'),
  flow: flowSchema.describe(
    "Their /genera… flow open, if one (#27; the owner's is the state's own `owner.flow`)"
  ),
  picture: pictureSchema,
});

/** The level-ups kept per player, newest last. */
const LEVEL_UPS_KEPT = 10;

const viaSchema = z
  .enum(['update', 'forced', 'listing'])
  .describe("The bot's own update, one out of turn, or a market listed");
const pointSchema = z.object({
  t: z.string(),
  value: z.number(),
  change: z.number(),
  pct: z.number(),
  via: viaSchema,
});

const companySchema = z.object({
  name: z.string().describe('Its latest name, as the market writes it, emoji included'),
  names: z
    .array(z.object({ name: z.string(), since: z.string() }))
    .describe('Every name it had, each since when'),
  quote: z
    .object({
      value: z.number(),
      change: z.number().describe('Since the update before'),
      pct: z.number(),
      direction: z.enum(['up', 'down', 'flat']),
      via: viaSchema,
      as_of: z.string().describe('Told'),
    })
    .nullable()
    .describe('Its latest value'),
  page: z
    .object({
      size: z.number(),
      max: z.number(),
      leader: playerRefSchema,
      power: z.number(),
      members: z.array(
        z.object({
          player: playerRefSchema,
          faction: z.string(),
          level: z.number(),
          power: z.number(),
        })
      ),
      value: z.number(),
      profile: z.string().nullable(),
      as_of: z.string().describe('Told'),
    })
    .nullable()
    .describe('Its page (/azienda), as last shown'),
  as_of: z.string().describe('Latest change'),
});

const shopItemSchema = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  price: z.number().describe('In coins (₭)'),
});

const discoveredVia = z
  .enum([
    'drop',
    'level-up',
    'inventory',
    'gift',
    'place',
    'shop',
    'generated',
    'recipe',
    'forwarded',
  ])
  .describe(
    'How it was first seen: a turn, a level-up, an inventory, a gift, a place, the shop, a generator, a recipe, a creation message forwarded to another bot'
  );
const catalogued = z.object({
  rarity: z.string(),
  tags: z.array(z.string()),
  first: z.string().describe('First seen'),
  via: discoveredVia,
  seen: z
    .string()
    .nullable()
    .describe(
      'When the game itself first saw it, by any sighting but a forwarded creation: its first, unless forwarded; none for a forwarded one not seen since'
    ),
});
export type Catalogued = z.infer<typeof catalogued>;

const ingredient = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
});
const recipeSchema = z.object({
  level: z.number().nullable().describe('Its level'),
  ingredients: z.array(ingredient).describe('What it takes, one of each, as last told'),
  made: z
    .object({ item: z.string(), rarity: z.string(), tags: z.array(z.string()) })
    .nullable()
    .describe('What it gives, once seen made'),
  as_of: z.string().describe('Told'),
});
export type Recipe = z.infer<typeof recipeSchema>;

/** How many of the bot's outages the health keeps, the oldest dropped first. */
export const OUTAGES_KEPT = 20;
const healthSchema = z.object({
  state: z.enum(HEALTH_STATES),
  since: date.describe('Since when'),
  reason: z.string().describe('What moved it'),
  latency: z.number().nullable().describe("The bot's last reply's latency (ms)"),
  outages: z
    .array(
      z.object({
        start: z.string().describe('Suspected'),
        down: date.describe('Found down'),
        replay: date.describe('Its replay began'),
        end: date.describe('Answering again'),
      })
    )
    .describe('Each time it stopped answering, the latest last'),
});
export type HealthSection = z.infer<typeof healthSchema>;

/** The health of a fresh instance: answering, as far as it knows. */
export function initialHealth(): HealthSection {
  return { state: 'up', since: null, reason: 'nothing heard yet', latency: null, outages: [] };
}

/** The state's schema: its sections, each described for the panel. */
export const stateSchema = z.object({
  owner: z
    .object({
      as_of: date.describe('Latest change'),
      player: playerRefSchema
        .nullable()
        .describe(
          "Who they are: the account's id once told, else their username (a ban, a profile); none until either"
        ),
      flow: flowSchema.describe(
        'Their /genera… flow open, if one (#27): every command of the readiness held until it closes'
      ),
    })
    .describe('Owner'),
  bans: z.record(z.string(), ban).describe('Banned players'),
  season: z
    .object({
      since: date.describe(
        "The season's start: the latest reset seen, or a rebuild's from a history (none: every sighting counts)"
      ),
      stale: z
        .boolean()
        .describe(
          'A reset was seen after the season the state holds began: it still holds the season before it, until a rebuild from exports that include the reset (docs/game-bots.md §6.5)'
        ),
    })
    .describe('The season the high-water marks are of (#18)'),
  accumulo: accumulo.describe('Accumulo'),
  players: z.record(z.string(), player).describe('Players'),
  inventory: inventorySchema.describe('Inventory'),
  places: z
    .record(
      z.string(),
      z.object({
        name: z.string(),
        level: z.number().nullable().describe('The level it asks'),
        items: z
          .array(
            z.object({
              item: z.string(),
              rarity: z.string(),
              tags: z.array(z.string()),
              level: z.object({ low: z.number(), high: z.number() }).nullable(),
            })
          )
          .describe('The items entering takes, one each, whichever way one comes'),
        guardians: z
          .array(z.string())
          .describe(
            'The places a guardian must have been made at, by anyone: a condition, not consumed'
          ),
        exits: z
          .array(z.object({ name: z.string(), code: z.string() }))
          .describe('Where one can go'),
        as_of: z.string().describe('Told'),
        requirements_as_of: z
          .string()
          .nullable()
          .describe(
            'When its level, items and guardians were last told (a statement, an arrival): none if never'
          ),
        media: z
          .array(mediaEntrySchema)
          .describe(
            'Its pictures, newest last: each its id (its bytes in the files), where it was seen'
          ),
      })
    )
    .describe(
      "The game's places, by code: what entering each takes, where one can go from it (as last told), and their pictures"
    ),
  guardians: z
    .record(z.string(), z.boolean())
    .describe(
      'Guardians made: by the code of a place a guardian is asked from, whether one has been made there (by anyone), as last told'
    ),
  market: z
    .object({
      as_of: date.describe('Latest change'),
      companies: z
        .record(z.string(), companySchema)
        .describe(
          "The companies there are, by id: each one's name (its latest, emoji included), its latest value, its page"
        ),
      schedule: z
        .object({
          last: date.describe('The latest update on schedule'),
          period_min: z.number().nullable().describe('The interval learned, in minutes'),
          gaps_min: z.array(z.number()).describe('The latest intervals seen, in minutes'),
          missed: z.array(z.string()).describe('The updates expected and not seen, latest last'),
          pending: date.describe(
            'The latest update off the schedule: the new one, if the next follows it'
          ),
        })
        .describe("The bot's updates: their interval, as their times tell, and those missed"),
    })
    .describe('Market'),
  market_history: z
    .object({
      series: z
        .record(z.string(), z.array(pointSchema))
        .describe("Each company there is's values through time, by id, oldest first"),
      gone: z
        .record(
          z.string(),
          companySchema.extend({
            gone: z.string().describe('Not quoted since'),
            points: z.array(pointSchema).describe('Its values through time, oldest first'),
          })
        )
        .describe(
          'The companies gone (deleted, closed, or missing for now), by id: as they were last, with their history; forgotten two weeks after their newest value'
        ),
    })
    .describe('Market history'),
  shop: z
    .object({
      day: date.describe('The day it sells for: the date in Italy, when it changes (YYYY-MM-DD)'),
      sagra: z.string().nullable().describe("The day's sagra, as the bot names it; none without"),
      items: z.array(shopItemSchema).describe("The day's items, in the listing's order"),
      as_of: date.describe('Last told'),
      bought: z
        .record(z.string(), z.array(z.string()))
        .describe("The day's items each player has bought, as their own listing marks them (✅)"),
      seen: z
        .record(
          z.string(),
          z.object({
            rarity: z.string(),
            tags: z.array(z.string()),
            first: z.string().describe('The first day it was seen on sale (YYYY-MM-DD)'),
            last: z.string().describe('The latest'),
            days: z.number().describe('The days it was seen on sale'),
          })
        )
        .describe('Every item the shop has been seen selling, by name'),
    })
    .describe('Shop'),
  catalogue: z
    .record(z.string(), catalogued)
    .describe(
      'Every item seen in the game, by name: its rarity and tags as last told, when and how first seen'
    ),
  recipes: z
    .record(z.string(), recipeSchema)
    .describe("The game's recipes, by name: their level, what they take and give, as last told"),
  creations: z
    .record(z.string(), creationSchema)
    .describe(
      "Who created what this season (#20), by id (the outcome's `<chat>/<message>`): each thing a generator made, its author"
    ),
  discoveries: discoveriesSchema.describe(
    "Who discovered what this season: each item's first owner (its first drop, inventory sighting, craft, purchase or gift) and its first owner in a group chat, each recipe's first craft"
  ),
  bestiary: bestiarySchema.describe(
    'The guardians seen made or fought this season (#31), by exact name: each one’s level, where it was seen, and its pictures'
  ),
  health: healthSchema.describe("The bot's health: whether it is answering now"),
  item_pictures: itemPicturesSchema.describe(
    "The items made usable whose picture the game showed (#33), by exact name: each picture, a /usa's answer or its creation's content, with who used it or made it usable"
  ),
  bots: z
    .record(
      z.string(),
      z.object({
        usernames: z
          .array(z.string())
          .describe(
            'The usernames the state may know it by, as the game or the directory gave them'
          ),
        since: z.string().describe('Known a bot since'),
      })
    )
    .describe('The bot accounts the game names, by id: none is a player'),
  names: itemNamesSchema.describe(
    'Item names that may be one item’s, renamed by hand (docs/game-bots.md §6.10): each pair, and what was told of it'
  ),
  last_seen: z
    .record(z.string(), z.string())
    .describe(
      'When the bot last named each catalogued item, by the name it gave it: that message’s time'
    ),
  looks: looksSchema
    .optional()
    .describe(
      'What complete looks at the ingredient menu told (docs/game-bots.md §6.11): the items they missed, and what the owner said of each; absent before any'
    ),
});

export type Holding = z.infer<typeof holding>;
export type Inventory = z.infer<typeof inventorySchema>;
export type Ban = z.infer<typeof ban>;
export type Accumulo = z.infer<typeof accumulo>;
export type Drift = z.infer<typeof drift>;
export type Player = z.infer<typeof player>;
export type LoreState = z.infer<typeof stateSchema>;

/** The accumulo of a fresh instance: nothing known, none counted. */
export function initialAccumulo(): Accumulo {
  return {
    as_of: null,
    count: 0,
    exact: false,
    max: null,
    ready: false,
    used_at: null,
    locked: null,
    drift: [],
  };
}

/** The state a fresh instance starts from. */
export function initialState(): LoreState {
  return {
    owner: { as_of: null, player: null, flow: null },
    bans: {},
    season: { since: null, stale: false },
    accumulo: initialAccumulo(),
    players: {},
    inventory: initialInventory(),
    places: {},
    guardians: {},
    market: initialMarket(),
    market_history: { series: {}, gone: {} },
    shop: initialShop(),
    catalogue: {},
    recipes: {},
    creations: {},
    discoveries: initialDiscoveries(),
    bestiary: {},
    health: initialHealth(),
    item_pictures: {},
    bots: {},
    names: initialItemNames(),
    last_seen: {},
  };
}

/** A shop nothing is known of. */
export function initialShop(): LoreState['shop'] {
  return { day: null, sagra: null, items: [], as_of: null, bought: {}, seen: {} };
}

/** A market nothing is known of. */
export function initialMarket(): LoreState['market'] {
  return { as_of: null, companies: {}, schedule: initialSchedule() };
}

/** An inventory nothing is known of. */
export function initialInventory(): Inventory {
  return { held: 0, items: {}, listed: null };
}

/** A player first heard of at `at`: nothing known yet. */
export function initialPlayer(at: string): Player {
  return {
    as_of: at,
    high_water: null,
    steps_seen: {},
    game: { name: null, level: null },
    turns: 0,
    unseen: 0,
    unseen_uses: 0,
    double_turns: 0,
    last_turn: null,
    last_command: null,
    rest_until: null,
    accumulo: initialAccumulo(),
    training: initialTraining(),
    xp: initialXp(),
    profile: null,
    stats: {},
    inventory: initialInventory(),
    listing: null,
    gear: {},
    investments: {},
    recipes: {},
    stats_drift: [],
    flow: null,
    picture: null,
  };
}

/** A player's XP, nothing seen. */
export function initialXp(): Player['xp'] {
  return { seen: 0, since_level: null, level_ups: [] };
}

/** A player's training, nothing known. */
export function initialTraining(): Player['training'] {
  return { seen: 0, unseen: 0, last: null, until: null };
}

/** What a turn brought into the inventory: one item, how many, and by what. */
interface Gain {
  item: string;
  qty: number;
  rarity: string;
  tags: string[];
  via: Holding['via'];
  /** An equippable item's level range, where the event tells it; none where it does not. */
  level?: Holding['level'];
}

const reward = z.object({
  item: z.string(),
  qty: z.number(),
  rarity: z.string(),
  tags: z.array(z.string()),
});
/** The parts of a turn's outcome the state reads (the parser's `Outcome`, which carries more). */
const outcomeSchema = z.looseObject({
  kind: z.string(),
  reason: z.string().optional(),
  item: z.string().optional(),
  qty: z.number().optional(),
  rarity: z.string().optional(),
  tags: z.array(z.string()).optional(),
  place: z.looseObject({}).optional(),
  accumulo: z.object({ ready: z.boolean(), sure: z.boolean() }).optional(),
  fight: z
    .looseObject({
      result: z.string().optional(),
      player: z.object({ name: z.string(), level: z.number() }).optional(),
      learned: z.number().optional(),
    })
    .optional(),
  retryMs: z.number().optional(),
});

function outcomeOf(e: BusEvent): z.infer<typeof outcomeSchema> | undefined {
  const o = outcomeSchema.safeParse(e['outcome']);
  return o.success ? o.data : undefined;
}

/** What a player's training event says (the parser's `loregame.training`). */
const trainingSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  result: z.enum(['trained', 'soon']),
  retryMs: z.number().optional(),
  learned: z.number().optional(),
  extra: z.number().optional(),
});

/** What a profile event says (the parser's `loregame.profile`). */
const profileSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  company: z.string().nullable(),
  level: z.number(),
  xp: z.number(),
  progress: z.number().nullable(),
  alignment: z.enum(['Bene', 'Male', 'Neutrale']),
  episode: z.number(),
  recipes: z.number().nullable(),
  coins: z.number(),
  obsession: z.object({ item: z.string(), count: z.number() }).nullable(),
  equipment: z.object({ armour: equippedSchema, amulet: equippedSchema, weapon: equippedSchema }),
  skills: z.record(z.string(), z.number()),
  effects: z.array(z.object({ name: z.string(), leftMs: z.number().nullable() })),
  titles: z.array(z.string()),
  location: z.object({ name: z.string(), code: z.string() }).nullable(),
  unread: z.array(z.string()),
});

/** What a level-up event says (the parser's `loregame.levelUp`). */
const levelUpSchema = z.looseObject({
  coins: z.number().optional(),
  skillPoints: z.number().optional(),
  player: z.string(),
  owner: z.boolean(),
  level: z.number(),
  items: z.array(reward),
});

/** Whose inventory an event moves: the owner's (the state's own), or another player's. */
type Whose = { owner: true } | { owner: false; player: string };

/**
 * The items an event gains, and whose: a turn's drop, a level-up's items (whatever brought it), the
 * owner's or another player's; none for anything else. The owner's turn is told twice (its
 * `loregame.turn` and its `loregame.playerTurn`): it counts from the first.
 */
function gainsOf(e: BusEvent): { whose: Whose; gains: Gain[] } | undefined {
  const real = (gains: Gain[]) => gains.filter((g) => g.qty > 0 && g.item !== '');
  if (e.type === LEVEL_UP_EVENT) {
    const u = levelUpSchema.safeParse(e);
    if (!u.success || (!u.data.owner && u.data.player === '')) return undefined;
    return {
      whose: u.data.owner ? { owner: true } : { owner: false, player: u.data.player },
      gains: real(u.data.items.map((r): Gain => ({ ...r, via: 'level-up' }))),
    };
  }
  if (e.type === PLAYER_TURN_EVENT) {
    const player = e['player'];
    if (e['owner'] === true || typeof player !== 'string' || player === '') return undefined;
    const gains = turnGains(e);
    return gains.length === 0 ? undefined : { whose: { owner: false, player }, gains };
  }
  if (e.type === PURCHASE_EVENT) {
    const b = purchaseSchema.safeParse(e);
    if (!b.success || (!b.data.owner && b.data.player === '')) return undefined;
    const { item, qty, rarity, tags } = b.data;
    return {
      whose: b.data.owner ? { owner: true } : { owner: false, player: b.data.player },
      gains: real([{ item, qty, rarity, tags, via: 'purchase' }]),
    };
  }
  if (e.type === GENERATED_EVENT || e.type === USED_EVENT) {
    const w = whoseOf(e);
    if (w === undefined) return undefined;
    const g = e.type === USED_EVENT ? undefined : generatedSchema.safeParse(e).data;
    const items =
      e.type === USED_EVENT
        ? (usedSchema.safeParse(e).data?.found ?? [])
        : g === undefined || g.gained === null || g.kind === 'recipe'
          ? // A recipe's is what it makes: its author receives nothing (§5.14).
            []
          : [g.gained];
    const via: Gain['via'] = e.type === USED_EVENT ? 'used' : 'generated';
    return {
      whose: w,
      gains: real(
        items.map(({ item, rarity, tags, level }) => ({ item, qty: 1, rarity, tags, via, level }))
      ),
    };
  }
  if (e.type === RECIPE_MADE_EVENT) {
    const w = whoseOf(e);
    const d = recipeMadeSchema.safeParse(e);
    if (w === undefined || !d.success) return undefined;
    const { item, qty, rarity, tags, level } = d.data.made;
    return { whose: w, gains: real([{ item, qty, rarity, tags, via: 'recipe', level }]) };
  }
  if (e.type !== TURN_EVENT) return undefined;
  const gains = turnGains(e);
  return gains.length === 0 ? undefined : { whose: { owner: true }, gains };
}

/** What a turn dropped. */
function turnGains(e: BusEvent): Gain[] {
  const o = outcomeOf(e);
  if (o === undefined) return [];
  const gains: Gain[] = [];
  if (o.kind === 'gain' && o.item !== undefined && o.item !== '')
    gains.push({
      item: o.item,
      qty: o.qty ?? 1,
      rarity: o.rarity ?? '',
      tags: o.tags ?? [],
      via: 'drop',
    });
  return gains.filter((g) => g.qty > 0 && g.item !== '');
}

const own = (items: Record<string, Holding>, name: string): Holding | undefined =>
  Object.hasOwn(items, name) ? items[name] : undefined;

/** What a ban or an unban event says (the parser's, `src/plugins/loregame.ts`). */
const banEventSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean().optional(),
  until: z.number().optional(),
});

const asIso = (ms: number): string => new Date(ms).toISOString();

/** Whether a time (ISO) is of the season the state holds: every one, while its start is not known. */
const inSeason = (s: Pick<LoreState, 'season'>, at: string): boolean =>
  s.season.since === null || Date.parse(at) >= Date.parse(s.season.since);

/**
 * The state after an event, as to the bans: a ban set or ended, and every ban that ended by the
 * event's time dropped (the state is a pure function of its events, so time is theirs).
 */
function reduceBans(state: LoreState, e: BusEvent): LoreState {
  const kept = Object.entries(state.bans).filter(
    ([, b]) => b.until === null || Date.parse(b.until) > e.t
  );
  let bans = kept.length === Object.keys(state.bans).length ? state.bans : Object.fromEntries(kept);
  const said = e.type === BAN_EVENT || e.type === UNBAN_EVENT ? banEventSchema.safeParse(e) : null;
  if (said?.success === true) {
    const { player, until } = said.data;
    if (e.type === UNBAN_EVENT) {
      if (Object.hasOwn(bans, player))
        bans = Object.fromEntries(Object.entries(bans).filter(([p]) => p !== player));
    } else if (until === undefined || until > e.t) {
      const end = until === undefined ? null : asIso(until);
      if (!Object.hasOwn(bans, player) || bans[player]?.until !== end)
        bans = { ...bans, [player]: { until: end, since: asIso(e.t) } };
    }
  }
  if (bans === state.bans) return state;
  return { ...state, owner: { ...state.owner, as_of: asIso(e.t) }, bans };
}

/** What the bot answered to the owner's `/accumulo` (the parser's `loregame.accumulo`). */
const replySchema = z.looseObject({
  result: z.enum(['short', 'idle', 'used', 'locked']),
  count: z.number().optional(),
  max: z.number().optional(),
  level: z.number().optional(),
});

/**
 * The accumulo with the disagreements it found added, the oldest forgotten. A disagreement that
 * repeats the last of its kind (the same counts, the same maximum) is not news: a player whose
 * Stoccaggio lowers the maximum has the bot's line at 19 against our 20 at every cycle, and says
 * so once.
 */
function withDrift(a: Accumulo, at: string, ...found: Omit<Drift, 'at' | 'max'>[]): Accumulo {
  const max = a.max ?? ACCUMULO_MAX;
  const news = found.filter((d) => {
    const last = a.drift.findLast((x) => x.kind === d.kind);
    return last?.counted !== d.counted || last.said !== d.said || last.max !== max;
  });
  if (news.length === 0) return a;
  return { ...a, drift: [...a.drift, ...news.map((d) => ({ ...d, at, max }))].slice(-DRIFT_KEPT) };
}

/**
 * Whether the bot's counter `said` disagrees with ours: when ours is exact, any other number; when
 * it is only counted from where we started, only a lower one (a count we missed turns of is
 * lower than the truth, never higher).
 */
const disagrees = (a: Accumulo, said: number): boolean =>
  a.exact ? said !== a.count : said < a.count;

/** The accumulo after a turn of the owner's: one more charge, and what the turn says of it. */
function afterTurn(a: Accumulo, e: BusEvent): Accumulo {
  const o = outcomeOf(e);
  // A reply that is no turn (a "too soon", a ban) charges nothing: only a turn has a place.
  if (o?.place === undefined) return a;
  const at = asIso(e.t);
  // Under the level the accumulo is not charged; the level-up that reaches it opens it
  // (`afterLevelUp`), after the turn that brought it, which charges nothing.
  if (a.locked !== null) return a;
  const count = a.count + 1;
  const max = a.max ?? ACCUMULO_MAX;
  const charged: Accumulo = { ...a, as_of: at, count };
  // A turn cut off lost the line along with the ending: it says nothing of the accumulo.
  if (o.kind === 'nothing' && o.reason === 'truncated') return charged;
  if (o.accumulo?.sure === true) {
    // Full, the bot says. It tells so before we count it so: the bot's word stands.
    const early = a.exact && !a.ready && count < max;
    return withDrift(
      { ...charged, ready: true },
      at,
      ...(early ? [{ kind: 'early' as const, counted: count, said: null }] : [])
    );
  }
  // A line quoted by a story (more than one) tells nothing either way.
  if (o.accumulo !== undefined) return charged;
  if (a.ready)
    // Full before and not now, and no use seen: it was used from somewhere we did not hear, so
    // this turn is the first after it, as far as we know.
    return withDrift({ ...charged, ready: false, count: 1, exact: false }, at, {
      kind: 'lapsed',
      counted: count,
      said: null,
    });
  return a.exact && count === max
    ? withDrift(charged, at, { kind: 'late', counted: count, said: null })
    : charged;
}

/** The accumulo after the bot's answer to the owner's `/accumulo`. */
function afterReply(a: Accumulo, e: BusEvent): Accumulo {
  const r = replySchema.safeParse(e);
  if (!r.success) return a;
  const at = asIso(e.t);
  const { result, count, max, level } = r.data;
  // Under the level nothing charges it: it is empty, whatever we counted before we knew.
  if (result === 'locked')
    return level === undefined
      ? a
      : { ...a, as_of: at, locked: level, count: 0, exact: true, ready: false };
  if (result === 'used') {
    const early = a.exact && !a.ready && a.count < (a.max ?? ACCUMULO_MAX);
    return withDrift(
      { ...a, as_of: at, count: 0, exact: true, ready: false, used_at: at, locked: null },
      at,
      ...(early ? [{ kind: 'used_early' as const, counted: a.count, said: null }] : [])
    );
  }
  if (count === undefined || max === undefined) return a;
  const found: Omit<Drift, 'at' | 'max'>[] = [];
  if (disagrees(a, count)) found.push({ kind: 'count', counted: a.count, said: count });
  // "Not yet" while we hold it full: the line we trusted was a story's, or the accumulo was used.
  if (result === 'short' && a.ready)
    found.push({ kind: 'not_ready', counted: a.count, said: count });
  const known: Accumulo = {
    ...a,
    as_of: at,
    count,
    exact: true,
    max,
    ready: result === 'idle',
    locked: null,
  };
  return withDrift(known, at, ...found);
}

/** The accumulo after a level-up: one that reaches the level its gate names opens it, empty. */
function afterLevelUp(a: Accumulo, level: number, t: number): Accumulo {
  return a.locked !== null && level >= a.locked
    ? { ...a, as_of: asIso(t), locked: null, count: 0, exact: false }
    : a;
}

/**
 * The state after an event, as to the accumulo: a turn charges it, the bot's answer sets it, a
 * level-up of the owner's may open it.
 */
function reduceAccumulo(state: LoreState, e: BusEvent): LoreState {
  const a =
    e.type === TURN_EVENT
      ? afterTurn(state.accumulo, e)
      : e.type === ACCUMULO_EVENT
        ? afterReply(state.accumulo, e)
        : e.type === LEVEL_UP_EVENT
          ? ownerLevelUp(state.accumulo, e)
          : state.accumulo;
  if (a === state.accumulo) return state;
  return { ...state, owner: { ...state.owner, as_of: asIso(e.t) }, accumulo: a };
}

/** The owner's accumulo after a level-up event, theirs or another player's (which changes none). */
function ownerLevelUp(a: Accumulo, e: BusEvent): Accumulo {
  const u = levelUpSchema.safeParse(e);
  return u.success && u.data.owner ? afterLevelUp(a, u.data.level, e.t) : a;
}

/** The level that unlocks the accumulo [M] (its gate: "Devi essere almeno di livello 4!"). */
const ACCUMULO_LEVEL = 4;
/** How soon after a turn another may be answered as a turn of its own [M]: within a minute. */
const DOUBLE_MS = 60_000;
/** How much sooner than the rest we predicted a turn must come to tell of a use of the accumulo. */
const EARLY_MS = 2 * 60_000;

/** What a player's event names: whose. */
const playerEventSchema = z.looseObject({ player: z.string() });

/**
 * A player after a turn of theirs, or a "too soon": a turn counted, their rest, their name and
 * level in the game, their accumulo charged; a "too soon" while we held them rested tells of a turn
 * played where the account does not read (their private chat), which charged their accumulo and
 * leaves its count a floor.
 */
function playerAfterTurn(p: Player, e: BusEvent): Player {
  const o = outcomeOf(e);
  if (o === undefined) return p;
  const at = asIso(e.t);
  if (o.kind === 'nothing' && o.reason === 'cooldown') {
    const rested = p.rest_until === null || Date.parse(p.rest_until) <= e.t;
    const missed = rested && p.last_turn !== null;
    return {
      ...p,
      as_of: at,
      ...(o.retryMs === undefined ? {} : { rest_until: asIso(e.t + o.retryMs) }),
      ...(missed
        ? {
            unseen: p.unseen + 1,
            accumulo: { ...p.accumulo, count: p.accumulo.count + 1, exact: false },
            // A turn unseen (one at least): what it moved, we cannot tell.
            stats: ['xp', 'episode', 'location', 'level'].reduce(
              (st, stat) =>
                move(st, stat, (v) => (stat === 'episode' ? Number(v) + 1 : v), false, at),
              p.stats
            ),
          }
        : {}),
    };
  }
  if (o.place === undefined) return p;
  const restMs = loreRestMs(o as unknown as Outcome);
  const fought = o.fight?.player;
  // A fight's line names the level before a level-up the turn brings (`loregame.levelUp`, after).
  const level = fought?.level ?? p.game.level;
  let accumulo = p.accumulo;
  // A turn well before the rest we predicted, with the accumulo full: it was used where we did
  // not hear (their private chat), so it starts again from 0 before this turn. Not full, the rest
  // was ended otherwise (an item), and the accumulo is not touched.
  const command = typeof e['command'] === 'string' ? e['command'] : null;
  // A turn within a minute of the last: the bot answers it as a turn at times [M] (most often a
  // /lore after an /avventura; docs/game-bots.md §2), so it tells of no use.
  // (A use the account heard since explains it first.)
  const usedSince =
    accumulo.used_at !== null && p.last_turn !== null && accumulo.used_at >= p.last_turn;
  const double = !usedSince && p.last_turn !== null && e.t - Date.parse(p.last_turn) <= DOUBLE_MS;
  const full =
    accumulo.ready || (accumulo.exact && accumulo.count >= (accumulo.max ?? ACCUMULO_MAX));
  const early =
    !double &&
    full &&
    p.last_turn !== null &&
    p.rest_until !== null &&
    Date.parse(p.rest_until) - e.t > EARLY_MS &&
    (accumulo.used_at === null || accumulo.used_at < p.last_turn);
  if (early)
    accumulo = { ...accumulo, count: 0, exact: true, ready: false, used_at: at, locked: null };
  // Below level 4 nothing charges it [M]: a level known from a fight or a level-up says so.
  if (level !== null && level < ACCUMULO_LEVEL && accumulo.locked === null)
    accumulo = { ...accumulo, locked: ACCUMULO_LEVEL, count: 0, exact: true, ready: false };
  else if (level !== null && level >= ACCUMULO_LEVEL && accumulo.locked !== null)
    accumulo = { ...accumulo, locked: null, exact: false };
  return {
    ...p,
    as_of: at,
    game: { name: fought?.name ?? p.game.name, level },
    turns: p.turns + 1,
    ...(early ? { unseen_uses: p.unseen_uses + 1 } : {}),
    ...(double ? { double_turns: p.double_turns + 1 } : {}),
    last_turn: at,
    last_command: command ?? p.last_command,
    rest_until: restMs === undefined ? p.rest_until : asIso(e.t + restMs),
    accumulo: afterTurn(accumulo, e),
    xp: gained(p.xp, turnXp(o)[0]),
    stats: afterTurnStats(p.stats, o, at),
  };
}

/**
 * A player's stats after a turn of theirs: its XP (§5.4), one more episode, the place it was in
 * (where the profile says they are: the last turn's place in all 31 of the owner's [M]), and the
 * level the XP makes, when it is exact.
 */
function afterTurnStats(stats: Stats, o: z.infer<typeof outcomeSchema>, at: string): Stats {
  const [n, known] = turnXp(o);
  let next = move(stats, 'xp', (v) => Number(v) + n, known, at);
  next = move(next, 'episode', (v) => Number(v) + 1, true, at);
  const place = o.place as { name?: unknown; code?: unknown } | undefined;
  if (typeof place?.name === 'string' && typeof place.code === 'string')
    next = placed(next, { name: place.name, code: place.code }, at);
  return levelled(next, at);
}

/** The level the XP makes, when the XP is exact and makes more than the level held. */
function levelled(stats: Stats, at: string): Stats {
  const xp = Object.hasOwn(stats, 'xp') ? stats['xp'] : undefined;
  const level = Object.hasOwn(stats, 'level') ? stats['level'] : undefined;
  if (xp?.exact !== true || level === undefined) return stats;
  const made = levelForXp(Number(xp.value));
  return made > Number(level.value) ? set(stats, 'level', made, level.exact, at) : stats;
}

/**
 * The XP a turn gives [M] (docs/game-bots.md §5.4): 1, plus a fight won's "+N", less 2 for a fight
 * lost; and whether that is all of it (a draw, or a turn cut off before its fight's end, is not
 * known to give the same).
 */
function turnXp(o: z.infer<typeof outcomeSchema>): [number, boolean] {
  const fight = o.fight?.result;
  if (fight === 'won') return [1 + (o.fight?.learned ?? 0), true];
  if (fight === 'lost') return [-1, true];
  if (fight === undefined) return [1, !(o.kind === 'nothing' && o.reason === 'truncated')];
  return [1, false];
}

/** XP gained (`n`, a loss if negative): the XP seen, and since the last level-up. */
function gained(xp: Player['xp'], n: number): Player['xp'] {
  if (n === 0) return xp;
  return {
    ...xp,
    seen: xp.seen + n,
    since_level: xp.since_level === null ? null : xp.since_level + n,
  };
}

/**
 * A player after their profile: the profile kept, each stat as it says, the effects' time left as
 * when they end; their stats checked against it (each held exactly and said otherwise, a mismatch
 * kept in `stats_drift`) and seeded from it again, exact; their level set from it, and their
 * accumulo opened or closed at the level its gate names.
 */
function playerAfterProfile(p: Player, e: BusEvent, links: Links): Player {
  const r = profileSchema.safeParse(e);
  if (!r.success) return p;
  const at = asIso(e.t);
  const d = r.data;
  const accumulo =
    d.level < ACCUMULO_LEVEL && p.accumulo.locked === null
      ? { ...p.accumulo, locked: ACCUMULO_LEVEL, count: 0, exact: true, ready: false }
      : afterLevelUp(p.accumulo, d.level, e.t);
  const profile: NonNullable<Player['profile']> = {
    as_of: at,
    company: d.company,
    level: d.level,
    xp: d.xp,
    progress: d.progress,
    alignment: d.alignment,
    episode: d.episode,
    recipes: d.recipes,
    coins: d.coins,
    obsession: d.obsession,
    equipment: d.equipment,
    skills: d.skills,
    effects: d.effects.map((f) => ({
      name: f.name,
      until: f.leftMs === null ? null : asIso(e.t + f.leftMs),
    })),
    titles: d.titles,
    location: d.location,
    unread: d.unread,
  };
  const said = statsOf(profile, at);
  // Its picture (#31): shown or not, when the event says (since 0.69.0, not an export's).
  const shown = profileShows(e);
  const chat = e['chat'];
  const message = e['message'];
  const picture =
    shown === undefined
      ? p.picture
      : withProfileSeen(
          p.picture,
          at,
          shown,
          typeof chat === 'string' && typeof message === 'string' ? { chat, message } : null
        );
  return {
    ...checked(p, said, e.t, at, links),
    as_of: at,
    game: { ...p.game, level: d.level },
    accumulo,
    profile,
    gear: learnt(p.gear, profile.equipment),
    picture,
  };
}

/**
 * A player after a snapshot of some of their stats (a profile, the skills menu, the slots listed):
 * each held exactly that it says otherwise kept as a mismatch, then those it says seeded from it,
 * exact; the others kept as they were. An item renamed (`links`) is no mismatch.
 */
function checked(p: Player, said: Stats, t: number, at: string, links?: Links): Player {
  const explained = bought(p.stats, said);
  const now = (stats: Stats): Stats => (links === undefined ? stats : statsNow(links, stats));
  const found: StatDrift[] = mismatches(now(p.stats), now(explained.said), t, at).filter(
    (d) => !explained.stats.includes(d.stat)
  );
  said = explained.said;
  return {
    ...p,
    stats: { ...p.stats, ...said },
    stats_drift:
      found.length === 0 ? p.stats_drift : [...p.stats_drift, ...found].slice(-STATS_DRIFT_KEPT),
  };
}

/**
 * The skills a snapshot says that points spent with the menu's buttons explain (docs/game-bots.md
 * §5.6): levels only raised, as many as the points left fell (a menu, which says them), or no more
 * than the points held (a profile, which does not, and then has them spent). Those are no
 * mismatch; anything else is.
 */
function bought(expected: Stats, said: Stats): { said: Stats; stats: string[] } {
  const n = skillsBought(expected, said);
  const points = Object.hasOwn(expected, 'skill_points') ? expected['skill_points'] : undefined;
  if (n === undefined || n === 0 || points?.exact !== true) return { said, stats: [] };
  const held = Number(points.value);
  const left = Object.hasOwn(said, 'skill_points') ? said['skill_points'] : undefined;
  if (left !== undefined)
    return held - Number(left.value) === n
      ? { said, stats: ['skills', 'skill_points'] }
      : { said, stats: [] };
  if (n > held) return { said, stats: [] };
  const skills = said['skills'] as Stats[string];
  return {
    // The points it spent, from those held: what it explains, not what it says.
    said: { ...said, skill_points: { value: held - n, exact: true, as_of: skills.as_of } },
    stats: ['skills', 'skill_points'],
  };
}

type Gear = Player['gear'];
type Worn = NonNullable<Player['profile']>['equipment'];
const SLOT_NAMES = ['armour', 'amulet', 'weapon'] as const;

/** The gear known, with each item worn in `equipment` learnt: its slot and its level range. */
function learnt(gear: Gear, equipment: Worn): Gear {
  let next = gear;
  for (const slot of SLOT_NAMES) {
    const worn = equipment[slot];
    if (worn === null) continue;
    const was = Object.hasOwn(next, worn.item) ? next[worn.item] : undefined;
    if (was?.slot === slot && JSON.stringify(was.level) === JSON.stringify(worn.level)) continue;
    next = { ...next };
    Object.defineProperty(next, worn.item, {
      value: { slot, level: worn.level },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return next;
}

/** The slot an item's tag says it goes in ("equipaggiabile 🗡"), if one does. */
function slotOfTags(tags: readonly string[]): (typeof SLOT_NAMES)[number] | undefined {
  for (const t of tags) {
    if (!t.startsWith('equipaggiabile ')) continue;
    if (t.includes('🗡')) return 'weapon';
    if (t.includes('🩺')) return 'amulet';
    if (t.includes('🛡') || t.includes('🥋')) return 'armour';
  }
  return undefined;
}

/** What a skills menu event says (the parser's `loregame.skills`). */
const skillsSchema = z.looseObject({
  skills: z.array(z.object({ name: z.string(), level: z.number() })),
  points: z.number(),
});

/** A player after their skills menu: their skills and points left, checked, then seeded. */
function playerAfterSkills(p: Player, e: BusEvent): Player {
  const r = skillsSchema.safeParse(e);
  if (!r.success) return p;
  const at = asIso(e.t);
  const skills = skillLevels(r.data);
  return {
    ...checked(
      p,
      {
        skills: { value: skills, exact: true, as_of: at },
        skill_points: { value: r.data.points, exact: true, as_of: at },
      },
      e.t,
      at
    ),
    as_of: at,
  };
}

/** What an equipment event says (the parser's `loregame.equipment`). */
const equipSchema = z.looseObject({
  kind: z.enum(['equipped', 'removed', 'listing']),
  item: z.string().optional(),
  removed: z.string().nullable().optional(),
  equipment: z
    .object({ armour: equippedSchema, amulet: equippedSchema, weapon: equippedSchema })
    .optional(),
});

/**
 * A player after an answer to their `/equipaggia`: the slots listed, checked and seeded; an item
 * equipped in the slot of the one it replaced, else in the slot their gear or their drops' tags
 * say it goes in, with the level range their gear knows; an item taken off, its slot emptied. A
 * slot or a range the state cannot tell leaves the equipment not exact.
 */
function playerAfterEquip(
  p: Player,
  e: BusEvent,
  inventory: LoreState['inventory'],
  links: Links
): Player {
  const r = equipSchema.safeParse(e);
  if (!r.success) return p;
  const at = asIso(e.t);
  const d = r.data;
  if (d.kind === 'listing' && d.equipment !== undefined)
    return {
      ...checked(p, { equipment: { value: d.equipment, exact: true, as_of: at } }, e.t, at, links),
      as_of: at,
      gear: learnt(p.gear, d.equipment),
    };
  const held = Object.hasOwn(p.stats, 'equipment') ? p.stats['equipment'] : undefined;
  if (held === undefined || d.item === undefined) return p;
  const worn = held.value as Worn;
  // Put on by one name, it may be taken off, or its slot known, by another it had.
  const now = (item: string): string => nameNow(links, item);
  const where = (item: string) =>
    SLOT_NAMES.find((s) => {
      const w = worn[s];
      return w !== null && now(w.item) === now(item);
    });
  if (d.kind === 'removed') {
    const slot = where(d.item);
    return {
      ...p,
      as_of: at,
      stats: set(
        p.stats,
        'equipment',
        slot === undefined ? worn : { ...worn, [slot]: null },
        held.exact && slot !== undefined,
        at
      ),
    };
  }
  const names = [d.item, ...[...(links.all.get(now(d.item)) ?? [])].reverse()];
  const known = names.map((n) => ownOf(p.gear, n)).find((g) => g !== undefined);
  const holding = names.map((n) => own(inventory.items, n)).find((h) => h !== undefined);
  const slot =
    (d.removed === null || d.removed === undefined ? undefined : where(d.removed)) ??
    known?.slot ??
    (holding === undefined ? undefined : slotOfTags(holding.tags));
  return {
    ...p,
    as_of: at,
    stats: set(
      p.stats,
      'equipment',
      slot === undefined
        ? worn
        : { ...worn, [slot]: { item: d.item, level: known?.level ?? null } },
      held.exact && slot !== undefined && known !== undefined,
      at
    ),
  };
}

/**
 * A player after a level-up, whatever brought it: their level, their accumulo opened at its level,
 * and the XP seen since the last level-up recorded with it (none if that one was not seen).
 */
function playerAfterLevelUp(p: Player, e: BusEvent): Player {
  const u = levelUpSchema.safeParse(e);
  if (!u.success) return p;
  const at = asIso(e.t);
  const { level } = u.data;
  // The bot's word on the level; its coins; and they hold its threshold at least [M]: XP short of
  // it missed a gain.
  let stats = set(p.stats, 'level', level, true, at);
  stats = move(stats, 'coins', (v) => Number(v) + (u.data.coins ?? 0), true, at);
  stats = move(stats, 'skill_points', (v) => Number(v) + (u.data.skillPoints ?? 0), true, at);
  const xp = Object.hasOwn(stats, 'xp') ? stats['xp'] : undefined;
  if (xp !== undefined && Number(xp.value) < xpForLevel(level))
    stats = set(stats, 'xp', xpForLevel(level), false, at);
  return {
    ...p,
    as_of: at,
    game: { ...p.game, level },
    accumulo: afterLevelUp(p.accumulo, level, e.t),
    stats,
    xp: {
      ...p.xp,
      since_level: 0,
      level_ups: [...p.xp.level_ups, { level, at, xp: p.xp.since_level }].slice(-LEVEL_UPS_KEPT),
    },
  };
}

/** How much later than the wait we predicted a training "too soon" may end, and agree. */
const TRAINING_SLACK_MS = 2 * 60_000;

/**
 * A player after their training, or a "too soon" to it: a training counted, with its wait of a day,
 * and the XP it gave; a "too soon" whose wait ends well after the one we predicted tells of a
 * training played where the account does not read (their private chat).
 */
function playerAfterTraining(p: Player, e: BusEvent): Player {
  const t = trainingSchema.safeParse(e);
  if (!t.success) return p;
  const at = asIso(e.t);
  const was = p.training;
  if (t.data.result === 'trained')
    return {
      ...p,
      as_of: at,
      // The "+N" is the XP it gives, Calistenico's extra included [M] (docs/game-bots.md §5.3).
      xp: gained(p.xp, t.data.learned ?? 0),
      stats: levelled(
        move(p.stats, 'xp', (v) => Number(v) + (t.data.learned ?? 0), true, at),
        at
      ),
      training: {
        ...was,
        seen: was.seen + 1,
        last: at,
        until: asIso(e.t + TRAINING_COOLDOWN_MIN * 60_000),
      },
    };
  if (t.data.retryMs === undefined) return p;
  // The bot's wait ends well after the one we predicted: a training since, which we did not see.
  const end = e.t + t.data.retryMs;
  const missed =
    was.last !== null && (was.until === null || end - Date.parse(was.until) > TRAINING_SLACK_MS);
  return {
    ...p,
    as_of: at,
    training: {
      ...was,
      ...(missed ? { unseen: was.unseen + 1 } : {}),
      until: asIso(e.t + t.data.retryMs),
    },
  };
}

/**
 * The state after an event, as to the players: any player's turn, `/accumulo`, training or
 * level-up.
 */
function reducePlayers(state: LoreState, e: BusEvent): LoreState {
  if (
    e.type !== PLAYER_TURN_EVENT &&
    e.type !== PLAYER_ACCUMULO_EVENT &&
    e.type !== TRAINING_EVENT &&
    e.type !== LEVEL_UP_EVENT &&
    e.type !== PROFILE_EVENT &&
    e.type !== SKILLS_EVENT &&
    e.type !== EQUIPMENT_EVENT
  )
    return state;
  const said = playerEventSchema.safeParse(e);
  if (!said.success || said.data.player === '') return state;
  const name = said.data.player;
  const at = asIso(e.t);
  const known = Object.hasOwn(state.players, name);
  const before = known ? (state.players[name] as Player) : initialPlayer(at);
  const links = nameLinksOf(state.names);
  let after = before;
  if (e.type === PLAYER_TURN_EVENT) after = playerAfterTurn(before, e);
  else if (e.type === TRAINING_EVENT) after = playerAfterTraining(before, e);
  else if (e.type === LEVEL_UP_EVENT) after = playerAfterLevelUp(before, e);
  else if (e.type === PROFILE_EVENT) after = playerAfterProfile(before, e, links);
  else if (e.type === SKILLS_EVENT) after = playerAfterSkills(before, e);
  else if (e.type === EQUIPMENT_EVENT)
    // Their inventory's tags tell an item's slot: the owner's is the state's own.
    after = playerAfterEquip(
      before,
      e,
      e['owner'] === true ? state.inventory : before.inventory,
      links
    );
  else {
    const a = afterReply(before.accumulo, e);
    if (a !== before.accumulo) after = { ...before, as_of: at, accumulo: a };
  }
  if (after === before && known) return state;
  return { ...state, players: { ...state.players, [name]: after } };
}

/** An item an event names, with its rarity: what the catalogue is fed. */
interface Named {
  item: string;
  rarity: string;
  /** None (`null`) where they are not told. */
  tags: string[] | null;
  via: Catalogued['via'];
}

/** A page of the ingredient picker, as its event tells it. */
const pickerPageSchema = z.looseObject({
  chat: z.string(),
  message: z.string(),
  items: z.array(z.object({ item: z.string(), rarity: z.string() })),
  page: z.object({
    number: z.number(),
    of: z.number(),
    filter: z.string(),
    selected: z.number(),
    cut: z.array(z.string()),
  }),
});
/** What the ingredient picker names (`src/ingredients.ts`). */
const ingredientsSchema = z.looseObject({
  items: z.array(
    z.object({ item: z.string(), rarity: z.string(), tags: z.array(z.string()).nullable() })
  ),
});

/** Every item an event names with its rarity (§6, the catalogue), anyone's. */
function namedIn(e: BusEvent): Named[] {
  const of = (
    items: readonly { item: string; rarity: string; tags: string[] | null }[],
    via: Named['via']
  ) => items.map(({ item, rarity, tags }) => ({ item, rarity, tags, via }));
  if (e.type === LEVEL_UP_EVENT) {
    const u = levelUpSchema.safeParse(e);
    return u.success ? of(u.data.items, 'level-up') : [];
  }
  if (e.type === TURN_EVENT || e.type === PLAYER_TURN_EVENT) return of(turnGains(e), 'drop');
  if (e.type === INVENTORY_EVENT) {
    const l = listingSchema.safeParse(e);
    return l.success ? of(l.data.items, 'inventory') : [];
  }
  if (e.type === GIFT_EVENT) {
    const g = giftSchema.safeParse(e);
    return g.success && g.data.kind === 'item' && g.data.item !== undefined
      ? [{ item: g.data.item, rarity: g.data.rarity ?? '', tags: g.data.tags ?? [], via: 'gift' }]
      : [];
  }
  if (e.type === TRAVEL_EVENT) {
    const t = travelSchema.safeParse(e);
    return t.success ? of(t.data.consumed ?? [], 'place') : [];
  }
  if (e.type === REQUIREMENTS_EVENT) {
    const r = requirementsSchema.safeParse(e);
    return r.success ? of(r.data.items, 'place') : [];
  }
  if (e.type === SHOP_EVENT) {
    const l = shopListingSchema.safeParse(e);
    return l.success ? of(l.data.items, 'shop') : [];
  }
  if (e.type === PURCHASE_EVENT) {
    const b = purchaseSchema.safeParse(e);
    return b.success ? of([b.data], 'shop') : [];
  }
  if (e.type === USED_EVENT) return of(usedSchema.safeParse(e).data?.found ?? [], 'drop');
  if (e.type === RECIPE_EVENT) {
    const d = recipeNeedsSchema.safeParse(e);
    return d.success ? of([...d.data.lacking, ...d.data.held], 'recipe') : [];
  }
  if (e.type === RECIPE_MADE_EVENT) {
    const d = recipeMadeSchema.safeParse(e);
    return d.success ? of([...d.data.used, d.data.made], 'recipe') : [];
  }
  if (e.type === INGREDIENTS_EVENT) {
    const p = ingredientsSchema.safeParse(e);
    return p.success ? of(p.data.items, 'recipe') : [];
  }
  if (e.type === GENERATED_EVENT) {
    const g = generatedSchema.safeParse(e);
    if (!g.success) return [];
    // A recipe's ingredients, its preview's; never what it makes, the game's secret (§5.14).
    if (g.data.kind === 'recipe') return of(g.data.used ?? [], 'recipe');
    const made =
      g.data.kind === 'item' && g.data.name !== null && g.data.code !== null
        ? [{ item: g.data.name, rarity: g.data.code, tags: g.data.tags ?? [] }]
        : [];
    return of([...made, ...(g.data.gained === null ? [] : [g.data.gained])], 'generated');
  }
  return [];
}

/**
 * The catalogue after `found`, seen at `at`: an item new is added, seen then; one known takes the
 * rarity and tags told now, and is seen then if it was not (one only forwarded); one told without
 * its rarity (a gift's, at times) is added only if new, with none. One told without its tags (a
 * picker's button) gives its rarity only where none is known, and never changes the tags.
 */
export function withCatalogued(
  catalogue: LoreState['catalogue'],
  found: readonly Named[],
  at: string
): LoreState['catalogue'] {
  let next = catalogue;
  for (const f of found) {
    if (f.item === '') continue;
    const was = ownOf(next, f.item);
    if (was === undefined) {
      const entry = { rarity: f.rarity, tags: f.tags ?? [], first: at, via: f.via, seen: at };
      next = withKey(next, f.item, entry);
      continue;
    }
    const seen = was.seen ?? at;
    const tags = f.tags ?? was.tags;
    const told =
      f.rarity !== '' &&
      (f.tags === null ? was.rarity === '' : was.rarity !== f.rarity || !sameTags(was.tags, tags));
    if (!told && seen === was.seen) continue;
    const now = told ? { rarity: f.rarity, tags } : {};
    next = withKey(next, f.item, { ...was, ...now, seen });
  }
  return next;
}

const sameTags = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((t, i) => t === b[i]);

/**
 * The catalogue as the state held its items before it kept one (the migration to 0.39.0): every
 * inventory's, the places', the shop's; each first seen when its section last told it, or `at`.
 */
export function catalogueOf(s: LoreState, at: string): LoreState['catalogue'] {
  const found: (Named & { t: string })[] = [];
  const via = (v: Holding['via']): Named['via'] =>
    v === 'listing' ? 'inventory' : v === 'purchase' ? 'shop' : v === 'used' ? 'drop' : v;
  const inventories = [s.inventory, ...Object.values(s.players).map((p) => p.inventory)];
  for (const inv of inventories)
    for (const [item, h] of Object.entries(inv.items))
      found.push({ item, rarity: h.rarity ?? '', tags: h.tags, via: via(h.via), t: h.date ?? at });
  for (const p of Object.values(s.places))
    for (const i of p.items) found.push({ ...i, via: 'place', t: p.as_of === '' ? at : p.as_of });
  for (const [item, x] of Object.entries(s.shop.seen))
    found.push({
      item,
      rarity: x.rarity,
      tags: x.tags,
      via: 'shop',
      t: `${x.first}T00:00:00.000Z`,
    });
  // The earliest first, so that each is first seen at its earliest.
  found.sort((x, y) => x.t.localeCompare(y.t));
  return found.reduce((c, f) => withCatalogued(c, [f], f.t), {} as LoreState['catalogue']);
}

/**
 * The catalogue with when the game itself first saw each entry kept without it (the migration to
 * 0.75.0): one first seen otherwise than forwarded, at its `first`; a forwarded one at the earliest
 * time the state's discoveries, inventories, shop, places or recipes name it, never before its
 * `first` (at it where they tell no time), else none. An entry with `seen` is kept as it is.
 */
export function catalogueSeen(s: Partial<LoreState>): LoreState['catalogue'] {
  const named = new Map<string, number>();
  const name = (item: string, at: string | null): void => {
    const t = at === null ? Number.NaN : Date.parse(at);
    const ms = Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
    named.set(item, Math.min(named.get(item) ?? Number.POSITIVE_INFINITY, ms));
  };
  const discoveries = s.discoveries ?? initialDiscoveries();
  for (const [item, d] of Object.entries(discoveries.items)) name(item, d.at);
  for (const d of Object.values(discoveries.recipes)) name(d.item, d.at);
  const inventories = [s.inventory, ...Object.values(s.players ?? {}).map((p) => p.inventory)];
  for (const inv of inventories)
    for (const [item, h] of Object.entries(inv?.items ?? {})) name(item, h.date);
  for (const [item, x] of Object.entries(s.shop?.seen ?? {}))
    name(item, `${x.first}T00:00:00.000Z`);
  for (const p of Object.values(s.places ?? {}))
    for (const i of p.items) name(i.item, p.requirements_as_of ?? p.as_of);
  for (const r of Object.values(s.recipes ?? {}))
    for (const i of [...r.ingredients, ...(r.made === null ? [] : [r.made])]) name(i.item, r.as_of);
  const seenOf = (item: string, c: Catalogued): string | null => {
    if (c.via !== 'forwarded') return c.first;
    const t = named.get(item);
    return t === undefined ? null : asIso(Math.max(t, Date.parse(c.first)));
  };
  return Object.fromEntries(
    Object.entries(s.catalogue ?? {}).map(([item, c]) => [
      item,
      Object.hasOwn(c, 'seen') ? c : { ...c, seen: seenOf(item, c) },
    ])
  );
}

const forwardedSchema = z.looseObject({
  item: z.string().min(1),
  rarity: z.string().min(1),
  at: z.string().refine((v) => !Number.isNaN(Date.parse(v))),
});

/**
 * An item a forwarded creation names (`FORWARDED_EVENT`): added as `forwarded`, first seen at the
 * message's original time, with its rarity and no tags, unless the catalogue lists it already: then
 * when it was made alone is kept, for its name's history (§6.10). It is no discovery: it owns the
 * item for no one (§6.6).
 */
function withForwarded(state: LoreState, e: BusEvent): LoreState {
  const f = forwardedSchema.safeParse(e);
  if (!f.success) return state;
  const { item, rarity, at } = f.data;
  const first = asIso(Date.parse(at));
  if (ownOf(state.catalogue, item) !== undefined) {
    const names = isMadeKnown(state, item, first)
      ? state.names
      : withForwardedMade(state.names, item, first);
    return names === state.names ? state : { ...state, names };
  }
  const entry: Catalogued = { rarity, tags: [], first, via: 'forwarded', seen: null };
  return withCatalogue(state, withKey(state.catalogue, item, entry), [item], e);
}

/**
 * The state with `catalogue`, each of `which` whose rarity is told now, and was not so before, asked
 * about with the names that look like it (§6.10).
 */
function withCatalogue(
  state: LoreState,
  catalogue: LoreState['catalogue'],
  which: readonly string[],
  e: BusEvent
): LoreState {
  if (catalogue === state.catalogue) return state;
  const told = which.filter(
    (item) => ownOf(catalogue, item)?.rarity !== ownOf(state.catalogue, item)?.rarity
  );
  const names = withRaised(state.names, catalogue, [...new Set(told)], asIso(e.t));
  return { ...state, catalogue, names };
}

/** Every item seen in the game, by name (§6). */
function reduceCatalogue(state: LoreState, e: BusEvent): LoreState {
  if (e.type === FORWARDED_EVENT) return withForwarded(state, e);
  if (e.type === GENERATED_EVENT && e['kind'] === 'utility') return withUsable(state, e['name']);
  const found = namedIn(e);
  if (found.length === 0) return state;
  const catalogue = withCatalogued(state.catalogue, found, asIso(e.t));
  return withCatalogue(
    state,
    catalogue,
    found.map((f) => f.item),
    e
  );
}

/** The creations of the items the state keeps, by the name each has: once per creations kept. */
const madeKept = new WeakMap<Creations, Map<string, Making[]>>();
function madeIn(creations: Creations): Map<string, Making[]> {
  let by = madeKept.get(creations);
  if (by === undefined) {
    by = new Map();
    for (const [, c] of ordered(creations)) {
      // One an amendment added was never seen: whoever amended it named it, not the game.
      if (c.source === 'amended' && c.message === null) continue;
      const item =
        c.kind === 'item' || c.kind === 'equipment' ? c.name : c.kind === 'recipe' ? c.gives : null;
      if (item == null) continue;
      const { at, chat, message } = c;
      const making = { at, chat, message, again: c.kind === 'equipment' };
      by.set(item, [...(by.get(item) ?? []), making]);
    }
    madeKept.set(creations, by);
  }
  return by;
}

/**
 * Every creation the state knows of an item of the exact name `item`: a generator's, a recipe's
 * product (a recipe makes an item of a new name), or one a forwarded message told. A blueprint's copy
 * is of an item there was already, and an item made usable is none.
 */
function madeOf(s: LoreState, item: string): Making[] {
  const entry = ownOf(s.catalogue, item);
  const forwarded = [
    ...(ownOf(s.names.made, item) ?? []),
    ...(entry?.via === 'forwarded' ? [entry.first] : []),
  ].map((at): Making => ({ at, chat: null, message: null, again: true }));
  return [...(madeIn(s.creations).get(item) ?? []), ...forwarded];
}

/** Whether the state knows of the creation of `item` made at `at`, told to the minute at worst. */
export const isMadeKnown = (s: LoreState, item: string, at: string): boolean =>
  madeOf(s, item).some((m) => Math.abs(Date.parse(m.at) - Date.parse(at)) <= SAME_WITHIN_MS);

/** The items an event tells the making of, by the exact name each was given. */
function makingIn(state: LoreState, e: BusEvent): (Made & { item: string })[] {
  if (e.type === GENERATED_EVENT) {
    const g = creationEventSchema.safeParse(e).data;
    const at = asIso(e.t);
    if (g === undefined || !inSeason(state, at)) return [];
    const item =
      g.kind === 'item' || g.kind === 'equipment'
        ? g.name
        : g.kind === 'recipe'
          ? g.gained?.item
          : null;
    return item == null ? [] : [{ item, at, chat: g.chat ?? null, message: g.answer ?? null }];
  }
  if (e.type === FORWARDED_EVENT) {
    const f = forwardedSchema.safeParse(e).data;
    if (f === undefined) return [];
    return [{ item: f.item, at: asIso(Date.parse(f.at)), chat: null, message: null }];
  }
  if (e.type !== CREATIONS_EVENT) return [];
  const seed = creationsSeedEventSchema.safeParse(e).data?.creations ?? [];
  return seed.flatMap(({ kind, name, gives, at, chat, message }) => {
    const item = kind === 'item' || kind === 'equipment' ? name : kind === 'recipe' ? gives : null;
    return item == null || !inSeason(state, at) ? [] : [{ item, at, chat, message }];
  });
}

/**
 * The state ready for an event that tells the making of an item under a name another item had, and
 * was linked by the owner to its current one (§6.10): what the name had becomes the current one's for
 * good, before the event is applied, and the name is free for the new item.
 */
function withNamesFreed(state: LoreState, e: BusEvent): LoreState {
  if (!state.names.pairs.some((p) => p.status === 'same' && p.joined === null)) return state;
  let s = state;
  for (const { item, ...made } of makingIn(state, e)) {
    const pair = brokenBy(s.names, item, made.at);
    if (pair === undefined) continue;
    const { [pair.old]: seen, ...rest } = s.last_seen;
    const last = ownOf(rest, pair.new);
    s = {
      ...joinedForGood(s, pair.old, pair.new),
      names: withJoined(s.names, pair, made, asIso(e.t)),
      last_seen:
        seen === undefined || (last !== undefined && last >= seen)
          ? rest
          : withKey(rest, pair.new, seen),
    };
  }
  return s;
}

const refusedItemsSchema = z.looseObject({
  reason: z.string(),
  items: z.array(z.object({ item: z.string(), rarity: z.string() })).optional(),
});

/** The events whose message is the bot's own word on the items it names, as they are now. */
const STATING = new Set([
  PLAYER_TURN_EVENT,
  LEVEL_UP_EVENT,
  INVENTORY_EVENT,
  GIFT_EVENT,
  TRAVEL_EVENT,
  REQUIREMENTS_EVENT,
  SHOP_EVENT,
  PURCHASE_EVENT,
  RECIPE_EVENT,
  RECIPE_MADE_EVENT,
  INGREDIENTS_EVENT,
]);

/** The types of the log's events that tell something of the item names (`namesInLog`). */
export const STATING_TYPES: readonly string[] = [...STATING, FLOW_REFUSED_EVENT];

/**
 * The items a message of the bot's own states as they are now (§6.10), and when it was first sent:
 * none for one that names items as they were or as a player typed them (a creation's own message, a
 * `/usa`'s answer, what a profile says is worn), nor for an edit whose message's time is not told.
 * The owner's turn is told by `loregame.playerTurn`, which names its message.
 */
function statedIn(e: BusEvent): Stated | undefined {
  let named: readonly { item: string; rarity: string }[] = [];
  if (STATING.has(e.type)) named = namedIn(e);
  else if (e.type === FLOW_REFUSED_EVENT) {
    // The items a name typed matches, each listed whole.
    const r = refusedItemsSchema.safeParse(e).data;
    if (r?.reason === 'several') named = r.items ?? [];
  }
  if (named.length === 0) return undefined;
  // A purchase is told by an edit of the shop's listing alone.
  const edited = e['edited'] === true || e.type === PURCHASE_EVENT;
  const sent = typeof e['sent'] === 'number' ? e['sent'] : edited ? undefined : e.t;
  if (sent === undefined) return undefined;
  const message = e['answer'] ?? e['message'];
  return {
    items: new Map(named.map((n) => [n.item, n.rarity])),
    sent,
    event: e.type,
    chat: typeof e['chat'] === 'string' && e['chat'] !== '' ? e['chat'] : null,
    message: typeof message === 'string' ? message : null,
  };
}

/** `last` with when `s` named each item it does that `catalogue` lists. */
function withLast(
  last: LoreState['last_seen'],
  s: Stated,
  catalogue: LoreState['catalogue']
): LoreState['last_seen'] {
  const at = asIso(s.sent);
  let next = last;
  for (const item of s.items.keys()) {
    const was = ownOf(next, item);
    if (Object.hasOwn(catalogue, item) && (was === undefined || was < at))
      next = withKey(next, item, at);
  }
  return next;
}

const namesLogSchema = z.looseObject({
  last: z.record(z.string(), z.string()),
  pairs: z.array(itemNamesSchema.shape.pairs.element),
});

/** The names of `s` with every pair its catalogue holds raised, at `at`; its own if all are. */
const allRaised = (s: LoreState, at: string): ItemNames =>
  withRaised(s.names, s.catalogue, Object.keys(s.catalogue), at);

/** Whether the catalogue holds a pair of names that look alike never raised (§6.10). */
export const holdsUnraised = (s: LoreState): boolean => allRaised(s, '') !== s.names;

/**
 * What the log's `entries` tell, in any order, of the item names of `s` raised at `at`, those its
 * catalogue holds and never raised (the event that hands it to the reducer raises them, at its
 * time); of `every` name, with it, for a state that never asked about any: when each was last named,
 * and the pairs told apart.
 */
export function namesInLog(
  s: LoreState,
  entries: readonly BusEvent[],
  at: string,
  every = false
): { last: LoreState['last_seen']; pairs: ItemPair[] } {
  const raised = withMade(allRaised(s, at), (item) => madeOf(s, item), at);
  const asked = every ? raised.pairs : raised.pairs.slice(s.names.pairs.length);
  let last: LoreState['last_seen'] = {};
  let names: ItemNames = { ...raised, pairs: asked };
  const of = names;
  for (const e of [...entries].sort((a, b) => a.t - b.t)) {
    const stated = statedIn(e);
    if (stated === undefined) continue;
    last = withLast(last, stated, s.catalogue);
    names = withStated(names, stated, asIso(e.t));
  }
  if (!every)
    last = Object.fromEntries(Object.entries(last).filter(([item]) => isPaired(of, item)));
  return { last, pairs: names.pairs.filter((p, i) => p !== asked[i]) };
}

/**
 * What an event tells of the item names (§6.10), once it is applied: when the bot last named each,
 * what tells those of a pair apart, and the owner's answer.
 */
function reduceNames(state: LoreState, e: BusEvent): LoreState {
  const at = asIso(e.t);
  let { names, last_seen } = state;
  if (e.type === NAMES_EVENT) {
    const a = nameAnswerSchema.safeParse(e).data;
    if (a !== undefined)
      names = withAnswer(names, a, at, {
        rarity: ownOf(state.catalogue, a.new)?.rarity ?? '',
        first: (name) => ownOf(state.catalogue, name)?.first ?? at,
      });
  }
  if (e.type === NAMES_LOG_EVENT) {
    const told = namesLogSchema.safeParse(e).data;
    names = allRaised(state, at);
    for (const [item, t] of Object.entries(told?.last ?? {})) {
      const was = ownOf(last_seen, item);
      if (was === undefined || was < t) last_seen = withKey(last_seen, item, t);
    }
    const pairs = names.pairs.map(
      (p) =>
        (p.evidence === null
          ? told?.pairs.find((q) => q.old === p.old && q.new === p.new && q.raised === p.raised)
          : undefined) ?? p
    );
    names = { ...names, pairs };
  }
  if (names.pairs.length > 0) names = withMade(names, (item) => madeOf(state, item), at);
  const stated = statedIn(e);
  if (stated !== undefined) {
    last_seen = withLast(last_seen, stated, state.catalogue);
    names = withStated(names, stated, at);
  }
  return names === state.names && last_seen === state.last_seen
    ? state
    : { ...state, names, last_seen };
}

/** Every name the item called `item` now had, that one first. */
const namesHad = (s: LoreState, item: string): [string, ...string[]] => [
  item,
  ...(nameLinksOf(s.names).all.get(item) ?? []).filter((n) => n !== item),
];

/** When the bot last named any of `names`, or it was made (ms). */
function lastNamed(s: LoreState, names: readonly string[]): number {
  const times = names.flatMap((n) => {
    const entry = ownOf(s.catalogue, n);
    return [
      ownOf(s.last_seen, n),
      entry?.seen,
      entry?.first,
      ...madeOf(s, n).map((m) => m.at),
    ].flatMap((at) => (at == null ? [] : [Date.parse(at)]));
  });
  return Math.max(Number.NEGATIVE_INFINITY, ...times);
}

/** Whether any of `names` is equipment's, by the tags the bot gave it or by its creation. */
const isEquipment = (s: LoreState, names: readonly string[]): boolean =>
  names.some(
    (n) =>
      ownOf(s.catalogue, n)?.tags.some((t) => t.startsWith('equipaggiabile')) === true ||
      madeIn(s.creations)
        .get(n)
        ?.some((m) => m.again) === true
  );

/** The item `item` (the entry `c`), called `names`, as a complete look asks about it. */
const askedOf = (s: LoreState, names: [string, ...string[]], c: Catalogued | undefined): Asked => ({
  names,
  rarity: c?.rarity ?? '',
  // One only forwarded tells no tags: it may be equipment.
  kind: isEquipment(s, names)
    ? 'equipment'
    : c === undefined || c.seen === null
      ? 'unknown'
      : 'listed',
  named: lastNamed(s, names),
});

/** What an event tells that finds an item missing again (§6.11). */
const saidIn = (s: LoreState, e: BusEvent): Said => ({ stated: statedIn(e), made: makingIn(s, e) });

/** The names an item missing is found by: an old name's record, the item linked since, its own. */
const foundBy = (s: LoreState, item: string): readonly string[] =>
  nameLinksOf(s.names).now.has(item) ? [item] : namesHad(s, item);

/** The page of the ingredient menu an event shows, with nothing selected; none if it shows none. */
function pageIn(e: BusEvent): SeenPage | undefined {
  const p = e.type === INGREDIENTS_EVENT ? pickerPageSchema.safeParse(e).data : undefined;
  if (p === undefined || p.page.selected > 0 || filteredBy(p.page.filter) === undefined)
    return undefined;
  const { number, of, filter, cut } = p.page;
  const sent = asIso(typeof e['sent'] === 'number' ? e['sent'] : e.t);
  const { chat, message, items } = p;
  return { chat, message, sent, at: asIso(e.t), number, of, filter, items, cut };
}

/** The answers on items missing an event gives: one, or several at once. */
function missingFactsIn(e: BusEvent): MissingFact[] {
  const several = z.looseObject({ answers: z.array(missingFactSchema) }).safeParse(e).data;
  if (several !== undefined) return several.answers;
  const one = missingFactSchema.safeParse(e).data;
  return one === undefined ? [] : [one];
}

const menusLogSchema = z.looseObject({
  menus: z.record(
    z.string(),
    z.object({ look: lookSchema, names: z.array(z.string()), cut: z.array(z.string()) })
  ),
});

/** The looks kept without what they listed (a state kept by game-bots 0.87.6), by rarity. */
const unreadLooks = (s: LoreState): [string, Look][] =>
  Object.entries(s.looks?.coverage ?? {}).flatMap(([rarity, c]) =>
    c.names === undefined && !isSpecialRarity(rarity) ? [[rarity, c.look] as [string, Look]] : []
  );
/** Whether the state keeps a look without what it listed (§6.11). */
export const holdsUnreadLook = (s: LoreState): boolean => unreadLooks(s).length > 0;

/**
 * What the looks `s` keeps without it listed, by rarity, as the log's `entries` tell: the very looks,
 * completed again by the same rules. One the log does not hold whole is not told.
 */
export function menusInLog(
  s: LoreState,
  entries: readonly BusEvent[]
): z.infer<typeof menusLogSchema>['menus'] {
  const unread = unreadLooks(s);
  const found = new Map<string, z.infer<typeof menusLogSchema>['menus'][string]>();
  let looks = initialLooks();
  for (const e of [...entries].sort((a, b) => a.t - b.t)) {
    const p = pageIn(e);
    if (p === undefined) continue;
    const page = withPage(looks, p);
    looks = page.looks;
    const { done } = page;
    if (done === undefined) continue;
    const covered = coverageOf(done, (name) => ownOf(s.catalogue, name)?.rarity ?? '');
    for (const [rarity, look] of unread)
      if (sameLook(look, done.look))
        found.set(rarity, { look, names: covered.get(rarity) ?? [], cut: [...done.cut] });
  }
  return Object.fromEntries(found);
}

/** `looks` with what the log told of those kept without what they listed. */
function withMenusRead(looks: Looks, e: BusEvent): Looks {
  const coverage = { ...looks.coverage };
  for (const [rarity, m] of Object.entries(menusLogSchema.safeParse(e).data?.menus ?? {})) {
    const kept = ownOf(coverage, rarity);
    if (kept !== undefined && kept.names === undefined && sameLook(kept.look, m.look))
      coverage[rarity] = { ...kept, names: m.names, cut: m.cut };
  }
  return { ...looks, coverage };
}

/**
 * What an event tells of the items the ingredient menu lists (§6.11), once the rest is applied: the
 * owner's answer, an item missing that the game names again, and a page of the menu.
 */
function reduceLooks(state: LoreState, e: BusEvent): LoreState {
  const was = state.looks ?? initialLooks();
  let looks = was;
  let { names } = state;
  if (e.type === MISSING_EVENT)
    for (const f of missingFactsIn(e)) looks = withMissingAnswer(looks, f, asIso(e.t));
  if (e.type === MENUS_LOG_EVENT) looks = withMenusRead(looks, e);
  if (Object.keys(looks.missing).length > 0)
    looks = withoutFound(looks, saidIn(state, e), (item) => foundBy(state, item));
  const p = pageIn(e);
  if (p !== undefined) {
    const page = withPage(looks, p);
    looks = page.looks;
    if (page.done !== undefined) {
      const after = withLook(looks, names.pairs, page.done, p.at, {
        items: Object.entries(linked(state).catalogue).map(([item, c]) =>
          askedOf(state, namesHad(state, item), c)
        ),
        names: Object.keys(state.catalogue),
        rarityOf: (name) => ownOf(state.catalogue, name)?.rarity ?? '',
        asked: (name) => askedOf(state, [name], ownOf(state.catalogue, name)),
      });
      looks = after.looks;
      if (after.pairs.some((x, i) => x !== names.pairs[i]))
        names = { ...names, pairs: after.pairs };
    }
  }
  return looks === was ? state : { ...state, names, looks };
}

/**
 * The names a state kept without any asked about (the migration to 0.87.0): each pair of its
 * catalogue raised at `at`, with what its creations tell; none linked.
 */
export function namesOf(s: LoreState, at: string): ItemNames {
  const names = withRaised(initialItemNames(), s.catalogue, Object.keys(s.catalogue), at);
  return withMade(names, (item) => madeOf(s, item), at);
}

/**
 * An item made usable (`/generautilizzo`): `[usabile]` from now on, as the bot writes it, in the
 * catalogue and wherever a player holds it. One the state does not know changes nothing: the
 * outcome tells no rarity, and its next sighting tells its tags.
 */
function withUsable(state: LoreState, item: unknown): LoreState {
  if (typeof item !== 'string') return state;
  const usable = <V extends { tags: string[] }>(all: Record<string, V>): Record<string, V> => {
    const was = ownOf(all, item);
    return was === undefined || was.tags.includes(USABLE_TAG)
      ? all
      : withKey(all, item, { ...was, tags: [...was.tags, USABLE_TAG] });
  };
  const inventory = (inv: Inventory): Inventory => {
    const items = usable(inv.items);
    return items === inv.items ? inv : { ...inv, items };
  };
  let players = state.players;
  for (const [key, p] of Object.entries(state.players)) {
    const inv = inventory(p.inventory);
    if (inv !== p.inventory) players = withKey(players, key, { ...p, inventory: inv });
  }
  return {
    ...state,
    catalogue: usable(state.catalogue),
    inventory: inventory(state.inventory),
    players,
  };
}

const levelSchema = z.object({ low: z.number(), high: z.number() }).nullable();

/** What a generator's event says of what it created: the creation kept of it. */
export const creationEventSchema = z.looseObject({
  kind: z.enum(CREATION_KINDS),
  name: z.string().nullable(),
  code: z.string().nullable(),
  text: z.string().nullable().optional(),
  chat: z.string().optional(),
  answer: z.string().nullable().optional(),
  gained: z.object({ item: z.string() }).nullable().optional(),
  what: z.string().nullable().optional(),
  content: contentSchema.nullable().optional(),
  sought: soughtSchema.optional(),
  tags: z.array(z.string()).optional(),
  level: levelSchema.optional(),
  media: z.string().nullable().optional(),
});
const seededSchema = creationSchema.pick({
  kind: true,
  name: true,
  code: true,
  text: true,
  gives: true,
  what: true,
  content: true,
  at: true,
  chat: true,
  message: true,
  author: true,
});
/** What `loregame.content` tells of what an item made usable holds. */
const retoldSchema = z.looseObject({
  chat: z.string(),
  answer: z.string(),
  name: z.string().nullable(),
  content: contentSchema.nullable(),
  sought: soughtSchema.optional(),
});
const correctionsSchema = z.looseObject({ corrections: z.array(correctionSchema) });
const creationsSeedEventSchema = z.looseObject({ creations: z.array(seededSchema) });
const amendSchema = z.looseObject({
  id: z.string().optional(),
  kind: z.enum(CREATION_KINDS).optional(),
  name: z.string().optional(),
  text: z.string().optional(),
  // The author's key, as `keyed` gives it from the amendment's reference.
  player: z.string(),
  reason: z.string(),
  made: z.string().optional(),
});

/**
 * Who an event is of, by reference (src/player-ref.ts), from its player's key (`keyed`): their id,
 * else their username; the owner's for the owner's turn (`loregame.turn` names none); none if not
 * known.
 */
function authorOfEvent(state: LoreState, e: BusEvent): PlayerRef | null {
  const key = e['player'];
  if (typeof key === 'string' && key !== '') return refOfKey(key);
  return e['owner'] === true || e.type === TURN_EVENT ? state.owner.player : null;
}

/** The place the player of an event surely stands at, by its code; none if not known. */
function standingAt(state: LoreState, e: BusEvent): string | null {
  const key = e['owner'] === true ? ownerKey(state) : e['player'];
  const p = typeof key === 'string' ? playerOf(state, key) : null;
  const at = p !== null && Object.hasOwn(p.stats, 'location') ? p.stats['location'] : undefined;
  const code = (at?.value as { code?: unknown } | null | undefined)?.code;
  return at?.exact === true && typeof code === 'string' ? code : null;
}

/**
 * Who created what this season (#20, src/creations.ts): a generator's outcome paired with its
 * player, live or replayed; a seed's, from the exports; an amendment of an author. A creation made
 * before the season's start is not kept, and a new start drops those before it.
 */
function reduceCreations(state: LoreState, e: BusEvent): LoreState {
  const keep = (creations: Creations): LoreState =>
    creations === state.creations ? state : { ...state, creations };
  // A new start, the event's (the marks' step, after this one, keeps it).
  if (e.type === SEASON_EVENT)
    return keep(madeSince(state.creations, typeof e['since'] === 'string' ? e['since'] : null));
  if (e.type === CREATIONS_EVENT) {
    const r = creationsSeedEventSchema.safeParse(e);
    if (!r.success) return state;
    let all = state.creations;
    for (const c of r.data.creations)
      if (inSeason(state, c.at))
        all = withCreation(
          all,
          doubted({ ...c, source: 'export', history: [], ...savedAtFirst(c.content) })
        );
    return keep(all);
  }
  if (e.type === AMEND_EVENT) {
    const r = amendSchema.safeParse(e);
    if (!r.success) return state;
    const { id, kind, name, text, player, reason, made } = r.data;
    if (player === '') return state;
    // Its author, as the state keeps them (`keyed`): their id, else their username.
    const author = refOfKey(player);
    // An item called otherwise now: the creation of its earliest name (§6.10).
    const links = nameLinksOf(state.names);
    const now =
      id === undefined && kind !== undefined && ITEM_KINDS.has(kind) && name !== undefined
        ? findCreation(linked(state).creations, { kind, name: nameNow(links, name) })
        : undefined;
    const ref = now === undefined ? { id, kind, name, text } : { id: now };
    const done = amended(state.creations, ref, author, asIso(e.t), reason, made);
    return done === undefined ? state : keep(done.creations);
  }
  if (e.type === CORRECTED_EVENT) {
    const r = correctionsSchema.safeParse(e);
    return r.success ? keep(corrected(state.creations, r.data.corrections)) : state;
  }
  if (e.type === CONTENT_EVENT) {
    const r = retoldSchema.safeParse(e);
    if (!r.success) return state;
    const { chat, answer, name, content, sought } = r.data;
    return keep(withRetold(state.creations, `${chat}/${answer}`, name, { content, sought }));
  }
  if (e.type !== GENERATED_EVENT) return state;
  const g = creationEventSchema.safeParse(e);
  const at = asIso(e.t);
  if (!g.success || !inSeason(state, at)) return state;
  // None if not known: the creation is kept all the same.
  const author = authorOfEvent(state, e);
  const { answer, chat } = g.data;
  // A story's outcome is a photo of it, if its player gave one: its picture, not fetched yet.
  const source: MediaEntry['source'] | undefined =
    g.data.kind === 'story' && g.data.media === 'photo' && chat != null && answer != null
      ? { chat, message: answer, via: 'creation', at }
      : undefined;
  const c: Creation = {
    kind: g.data.kind,
    name: g.data.name,
    code: g.data.code,
    text: g.data.text ?? null,
    at,
    chat: g.data.chat ?? null,
    message: g.data.answer ?? null,
    source: 'live',
    author: { player: author, via: 'seen' },
    history: [],
    ...(g.data.kind === 'recipe' ? { gives: g.data.gained?.item ?? null } : {}),
    // An item made usable: what it holds (#33).
    ...(g.data.kind === 'utility'
      ? {
          what: g.data.what ?? null,
          content: g.data.content ?? null,
          ...savedAtFirst(g.data.content),
          ...(g.data.sought === undefined
            ? {}
            : { sought: seekingAtFirst(g.data.sought, g.data.what) }),
        }
      : {}),
    // An item's outcome may say more after its rarity.
    ...(g.data.kind === 'item' && g.data.tags !== undefined ? { tags: g.data.tags } : {}),
    ...(g.data.kind === 'item' && g.data.level !== undefined ? { level: g.data.level } : {}),
    // A guardian is made where its player stands (§5.9).
    ...(g.data.kind === 'guardian' ? { place: standingAt(state, e) } : {}),
    ...(source === undefined ? {} : { media: [{ id: null, kind: 'unknown' as const, source }] }),
  };
  return keep(withCreation(state.creations, doubted(c)));
}

/**
 * The guardians (#31, src/bestiary.ts): each made (a generator's outcome) or fought (any player's
 * turn), live or replayed; those a backfill found in the log; one a creation message forwarded to
 * another bot names, by the message's time. Before the season's start, none; a new start drops
 * those seen only before it.
 */
function reduceBestiary(state: LoreState, e: BusEvent): LoreState {
  const keep = (bestiary: Bestiary): LoreState =>
    bestiary === state.bestiary ? state : { ...state, bestiary };
  if (e.type === SEASON_EVENT)
    return keep(bestiarySince(state.bestiary, typeof e['since'] === 'string' ? e['since'] : null));
  if (e.type === GUARDIAN_FORWARDED_EVENT) {
    const f = forwardedGuardianOf(e);
    return f === undefined || !inSeason(state, f.at)
      ? state
      : keep(withForwardedGuardian(state.bestiary, f));
  }
  if (e.type === BESTIARY_EVENT) {
    const r = bestiaryEventSchema.safeParse(e);
    if (!r.success) return state;
    let b = state.bestiary;
    for (const s of r.data.sightings) if (inSeason(state, s.at)) b = withSighting(b, s);
    return keep(b);
  }
  const s = guardianSightingOf(e);
  return s === undefined || !inSeason(state, s.at) ? state : keep(withSighting(state.bestiary, s));
}

/**
 * Who discovered what this season (src/discoveries.ts): an item's first drop for anyone (a turn's
 * gain, what a used item found, a level-up's reward), its first sighting in an inventory listing,
 * its first craft, its first purchase (the buyer's) or gift (the giver's): its first owner, and its
 * first owner in a group chat; a recipe's first craft, with the item it gave and its story. Before
 * the season's start, none; a new start drops those before it.
 */
function reduceDiscoveries(state: LoreState, e: BusEvent): LoreState {
  const keep = (discoveries: Discoveries): LoreState =>
    discoveries === state.discoveries ? state : { ...state, discoveries };
  if (e.type === SEASON_EVENT)
    return keep(foundSince(state.discoveries, typeof e['since'] === 'string' ? e['since'] : null));
  const at = asIso(e.t);
  const since = state.season.since;
  if (since !== null && Date.parse(at) < Date.parse(since)) return state;
  const items = discoveredIn(e);
  if (items.length === 0 && e.type !== RECIPE_MADE_EVENT) return state;
  const by = authorOfEvent(state, e);
  const message = e['answer'] ?? e['message'];
  const found = {
    at,
    by,
    chat: typeof e['chat'] === 'string' && e['chat'] !== '' ? e['chat'] : null,
    message: typeof message === 'string' ? message : null,
    place: placeOfEvent(state, e, by === null ? null : keyOfRef(by)),
  };
  let next = withItemsFound(state.discoveries, items, found);
  if (e.type === RECIPE_MADE_EVENT) {
    const r = recipeMadeSchema.safeParse(e);
    if (r.success)
      next = withRecipeFound(next, {
        ...found,
        recipe:
          recipeMadeOf(
            state,
            r.data.used,
            r.data.made,
            typeof e['story'] === 'string' ? e['story'] : null
          ) ?? null,
        item: r.data.made.item,
        rarity: r.data.made.rarity,
        story: typeof e['story'] === 'string' && e['story'] !== '' ? e['story'] : null,
      });
  }
  return keep(next);
}

/**
 * The discoveries with each item an inventory the state keeps holds found by its holder, at the time
 * the state last set it (the migration to 0.63.0): the earliest ownership the state still knows of
 * (`date` is when a holding was last set, so its owner held it by then, if not earlier), this
 * season's alone. The earlier record wins, so a holding set later changes nothing. How: the
 * holding's own way, a purchase's, a level-up's, a craft's or a drop's, else `inventory`; where:
 * none, the state kept none. A gift's receiver holds it too, by then: a holding of theirs counts as
 * an inventory's.
 */
export function ownedFound(s: LoreState): Discoveries {
  const since = s.season.since;
  const from = since === null ? Number.NEGATIVE_INFINITY : Date.parse(since);
  const viaOf = (v: Holding['via']): DiscoveryVia =>
    v === 'purchase' || v === 'level-up' || v === 'drop'
      ? v
      : v === 'recipe'
        ? 'craft'
        : v === 'used'
          ? 'drop'
          : 'inventory';
  const owners: { inv: Inventory; by: PlayerRef | null }[] = [
    { inv: s.inventory, by: s.owner.player },
    ...Object.entries(s.players).map(([key, p]) => ({ inv: p.inventory, by: refOfKey(key) })),
  ];
  let next = s.discoveries;
  for (const { inv, by } of owners)
    for (const [item, h] of Object.entries(inv.items)) {
      if (h.date === null || !(Date.parse(h.date) >= from)) continue;
      next = withItemsFound(next, [{ item, via: viaOf(h.via) }], {
        at: h.date,
        by,
        chat: null,
        message: null,
        place: null,
      });
    }
  return next;
}

/**
 * The discoveries with each item's kept without its first ownership in a group given it (the
 * migration to 0.76.0, `withGroupsKnown`): the discovery itself if it happened in a group chat; else
 * the earliest ownership of the item in a group the state keeps with its chat, a recipe's first
 * craft (the item it gave, the crafter's) or a page of a player's latest inventory listing (each
 * item it listed, theirs, at the page's time); else none.
 */
export function groupFound(s: Partial<LoreState>): Discoveries {
  const discoveries = s.discoveries ?? initialDiscoveries();
  const inGroups: { item: string; owned: ItemOwnership }[] = [];
  for (const r of Object.values(discoveries.recipes)) {
    const { recipe: _, item, rarity: __, story: ___, ...o } = r;
    inGroups.push({ item, owned: { ...o, via: 'craft' } });
  }
  for (const [key, p] of Object.entries(s.players ?? {})) {
    const l = p.listing;
    if (l === null) continue;
    for (const [item, h] of Object.entries(l.items))
      if (h.date !== null)
        inGroups.push({
          item,
          owned: {
            at: h.date,
            by: refOfKey(key),
            via: 'inventory',
            chat: l.chat,
            message: l.message,
            place: null,
          },
        });
  }
  return withGroupsKnown(discoveries, inGroups);
}

/**
 * Where an event happened, in the game (#24): a turn's own place; else the player's place as the
 * state knew it then (their `location`, the latest turn's, kept before this step); none if not known.
 */
function placeOfEvent(
  state: LoreState,
  e: BusEvent,
  who: string | null
): { name: string; code: string } | null {
  const o = e.type === TURN_EVENT || e.type === PLAYER_TURN_EVENT ? outcomeOf(e) : undefined;
  const p = o?.place as { name?: unknown; code?: unknown } | undefined;
  if (typeof p?.name === 'string' && typeof p.code === 'string')
    return { name: p.name, code: p.code };
  const key = who === null || !isId(who) ? undefined : keyIn(state, who);
  const loc = key === undefined ? undefined : state.players[key]?.stats['location']?.value;
  const v = loc as { name?: unknown; code?: unknown } | undefined;
  return typeof v?.name === 'string' && typeof v.code === 'string'
    ? { name: v.name, code: v.code }
    : null;
}

/**
 * The recipe a craft recites the story of (#24): the season's recipe created with that exact
 * description, when no listed recipe tells it; none if none, or several.
 */
function recipeByStory(state: LoreState, story: string | null): string | undefined {
  if (story === null || story.trim() === '') return undefined;
  const text = story.trim();
  const fits = Object.values(state.creations).filter(
    (c) => c.kind === 'recipe' && c.name !== null && c.text?.trim() === text
  );
  return fits.length === 1 ? (fits[0]?.name ?? undefined) : undefined;
}

/**
 * The items an event shows a player owns, and how: a discovery's, its first owner's. A purchase is
 * the buyer's; a gift, the giver's (the event's player), who owned it already. A shop's listing owns
 * nothing for anyone.
 */
function discoveredIn(e: BusEvent): { item: string; via: DiscoveryVia }[] {
  const of = (items: readonly { item: string }[], via: DiscoveryVia) =>
    items.map(({ item }) => ({ item, via }));
  if (e.type === PURCHASE_EVENT) {
    const b = purchaseSchema.safeParse(e);
    return b.success ? of([b.data], 'purchase') : [];
  }
  if (e.type === GIFT_EVENT) {
    const g = giftSchema.safeParse(e).data;
    return g?.kind === 'item' && g.item !== undefined ? of([{ item: g.item }], 'gift') : [];
  }
  if (e.type === TURN_EVENT || e.type === PLAYER_TURN_EVENT) return of(turnGains(e), 'drop');
  if (e.type === USED_EVENT) return of(usedSchema.safeParse(e).data?.found ?? [], 'drop');
  if (e.type === LEVEL_UP_EVENT)
    return of(levelUpSchema.safeParse(e).data?.items ?? [], 'level-up');
  if (e.type === INVENTORY_EVENT)
    return of(listingSchema.safeParse(e).data?.items ?? [], 'inventory');
  if (e.type === RECIPE_MADE_EVENT) {
    const made = recipeMadeSchema.safeParse(e).data?.made;
    return made === undefined ? [] : of([made], 'craft');
  }
  return [];
}

/** The next state: an event's gains added to the inventory, a ban set or ended (pure). */
/** The reducer's steps, in order: each a part of the state, after an event. */
const STEPS: readonly ((s: LoreState, e: BusEvent) => LoreState)[] = [
  reduceBots,
  // Before the inventories': what they keep aside is of the names it asks about.
  reduceCatalogue,
  reduceBans,
  reduceAccumulo,
  reducePlayers,
  reduceListing,
  reducePlaces,
  reduceGift,
  reduceNeutral,
  reduceMarket,
  reduceShop,
  reducePurchase,
  reduceGenerators,
  reduceCreations,
  reduceBestiary,
  // Before the recipes': this craft may teach them its recipe, which `recipeMadeOf` reads.
  reduceDiscoveries,
  reduceRecipes,
  reduceUses,
  reduceMedia,
  reduceHealth,
  reduceHighWater,
  reduceFlow,
  reduceFlowRefused,
  reduceCreatedFacts,
  reduceSaved,
  // After the catalogue and the creations: it reads what the event made of both.
  reduceNames,
  // After the names: a look is of what the bot had named before it, by the names items have now.
  reduceLooks,
];

const flowRefusedSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  flow: z.enum(FLOW_KINDS).nullable(),
  reason: z.string(),
  command: z.boolean(),
  cost: z.number().nullable(),
  coins: z.number().optional(),
});

/**
 * A refusal in a player's flow (§5.13), as evidence of what they hold, only where it can mean one
 * thing: `Non possiedi l'oggetto!` to their `/genera…` itself, no generator of its kind; the coins
 * asked after their confirmation, the very cost it said, fewer than that (how many is not told).
 */
function reduceFlowRefused(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== FLOW_REFUSED_EVENT) return state;
  const r = flowRefusedSchema.safeParse(e);
  const whose = whoseOf(e);
  if (!r.success || whose === undefined) return state;
  const at = asIso(e.t);
  const { flow, reason, command, cost, coins } = r.data;
  if (reason === 'item' && command && flow !== null) {
    const inv = inventoryOf(state, whose);
    const h = inv === undefined ? undefined : own(inv.items, GENERATORS[flow]);
    if (inv === undefined || h === undefined || (h.qty === 0 && h.exact)) return state;
    const none = { ...h, qty: 0, exact: true, date: at };
    const items = withItem(inv.items, GENERATORS[flow], none);
    return withInventory(state, whose, { ...inv, items, held: heldOf(items) }, at);
  }
  const key = whose.owner ? ownerKey(state) : whose.player;
  const p = key === null ? null : playerOf(state, key);
  if (reason !== 'coins' || coins === undefined || cost !== coins || p === null || key === null)
    return state;
  const held = Object.hasOwn(p.stats, 'coins') ? Number(p.stats['coins']?.value) : undefined;
  if (held === undefined || held < coins) return state;
  const stats = move(p.stats, 'coins', () => coins - 1, false, at);
  return { ...state, players: withKey(state.players, key, { ...p, as_of: at, stats }) };
}

/**
 * What the event log told of the creations, where the state lacks it (src/backfill.ts): a recipe's
 * level and ingredients, and what its creation gives; the level of equipment a generator gave, on
 * its holder's copy; the place a guardian was made at; the message that held an item made usable's
 * content; the author of a creation kept without one. Nothing known is changed, and nothing the creation cost, consumed or gave is counted
 * again. The same twice changes nothing.
 */
function reduceCreatedFacts(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== CREATED_FACTS_EVENT) return state;
  const f = createdFactsSchema.safeParse(e);
  if (!f.success) return state;
  let { recipes, creations } = state;
  for (const r of f.data.recipes) {
    if (!inSeason(state, r.at)) continue;
    const told = { level: recipeLevelOf(r.code), ingredients: r.ingredients };
    recipes = withRecipeCreated(recipes, r.name, told, r.at);
    const c = ownOf(creations, r.creation);
    if (c?.kind === 'recipe' && c.name === r.name && c.gives == null && r.gives !== null)
      creations = withKey(creations, r.creation, {
        ...c,
        gives: r.gives,
        code: c.code ?? r.code,
        text: c.text ?? r.text ?? null,
      });
  }
  for (const a of f.data.authors ?? []) {
    const c = ownOf(creations, a.creation);
    const player = a.owner
      ? (state.owner.player ?? a.player)
      : a.player && refOfKey(keyFor(state, a.player));
    if (c?.author.player === null && c.author.via === 'seen' && player !== null)
      creations = withKey(creations, a.creation, { ...c, author: { player, via: 'seen' } });
  }
  for (const g of f.data.guardians) {
    const c = ownOf(creations, g.creation);
    if (c?.kind === 'guardian' && c.place == null)
      creations = withKey(creations, g.creation, { ...c, place: g.place });
  }
  for (const { creation, content } of f.data.contents)
    creations = withContent(creations, creation, content);
  let s: LoreState =
    recipes === state.recipes && creations === state.creations
      ? state
      : { ...state, recipes, creations };
  for (const { player, owner, item, rarity, level } of f.data.equipment) {
    const levelled = (inv: Inventory): Inventory => {
      const h = own(inv.items, item);
      return h === undefined || h.qty === 0 || h.level !== undefined || h.rarity !== rarity
        ? inv
        : { ...inv, items: withItem(inv.items, item, { ...h, level }) };
    };
    if (owner) {
      const inventory = levelled(s.inventory);
      if (inventory !== s.inventory) s = { ...s, inventory };
      continue;
    }
    const key = player === null ? undefined : keyFor(s, player);
    const p = key === undefined ? undefined : ownOf(s.players, key);
    if (key === undefined || p === undefined) continue;
    const inventory = levelled(p.inventory);
    if (inventory !== p.inventory)
      s = { ...s, players: withKey(s.players, key, { ...p, inventory }) };
  }
  return s;
}

const savedEventSchema = z.looseObject({
  creation: z.string(),
  content: contentSchema.optional(),
  saved: savedSchema.optional(),
  /** Its content is one found by a search. */
  found: z.literal(true).optional(),
  /** The search for its content, over, or why it is not yet. */
  seeking: seekingSchema.pick({ state: true, why: true }).optional(),
  /** The bytes of another message that could be its content. */
  other: z.object({ message: z.string(), kept: z.string().nullable() }).optional(),
});

/**
 * What became of the bytes of a creation's content (`SAVED_EVENT`), and the content itself where the
 * state lacks it, or where a search found it; how that search stands.
 */
function reduceSaved(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== SAVED_EVENT) return state;
  const s = savedEventSchema.safeParse(e);
  if (!s.success) return state;
  const { creation, content, saved, found, seeking, other } = s.data;
  let { creations } = state;
  if (found === true && content !== undefined && saved !== undefined)
    creations = withFound(creations, creation, content, saved);
  else {
    if (content !== undefined) creations = withContent(creations, creation, content);
    if (saved !== undefined) creations = withSaved(creations, creation, saved);
  }
  if (seeking !== undefined) creations = withSeeking(creations, creation, seeking);
  if (other !== undefined)
    creations = withOtherKept(creations, creation, other.message, other.kept);
  return creations === state.creations ? state : { ...state, creations };
}

const flowEventSchema = z.looseObject({
  player: z.string().optional(),
  owner: z.boolean(),
  open: z.boolean(),
  flow: flowSchema.unwrap().shape.flow,
  chat: z.string(),
});

/**
 * A player's generator flow opened or closed (#27, docs/game-bots.md §5.13): the owner's in
 * `owner.flow`, another's in their record; none once closed.
 */
function reduceFlow(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== FLOW_EVENT) return state;
  const f = flowEventSchema.safeParse(e);
  if (!f.success) return state;
  const at = asIso(e.t);
  const flow: FlowOpen = f.data.open ? { flow: f.data.flow, since: at, chat: f.data.chat } : null;
  if (f.data.owner) {
    if (flow === null && state.owner.flow === null) return state;
    return { ...state, owner: { ...state.owner, as_of: at, flow } };
  }
  const key = f.data.player;
  if (key === undefined || key === '') return state;
  const p = playerOf(state, key);
  if (p === null && flow === null) return state;
  if (p !== null && p.flow === null && flow === null) return state;
  const base = p ?? initialPlayer(at);
  return { ...state, players: withKey(state.players, key, { ...base, as_of: at, flow }) };
}

/** A ladder step: a place code of a ladder (B, M, N) and its number. `X` and others are none. */
export function stepOf(code: string): number | undefined {
  const m = /^[BMN](\d+)$/u.exec(code);
  return m === null ? undefined : Number(m[1]);
}

/** When a player was seen at a step: first and last (#19). */
export type Seen = { first: string; last: string };

/**
 * A step's sightings of the season that began at `since` (#18, #19): all, without one; none if
 * last seen before it. A span across it (first seen before, seen again since) is this season's
 * from its last alone: a reset makes every place new, so a sighting before it says nothing of when
 * the player reached the step again, and the last is the one sure to be this season's.
 */
export function thisSeason(seen: Seen, since: string | null): Seen | undefined {
  if (since === null) return seen;
  const start = Date.parse(since);
  if (Date.parse(seen.last) < start) return undefined;
  return Date.parse(seen.first) < start ? { first: seen.last, last: seen.last } : seen;
}

/** When a step's sightings count since `since`: from its first this season; none if none. */
function countedFrom(seen: Seen, since: string | null): string | undefined {
  return thisSeason(seen, since)?.first;
}

/** `seen` with only the sightings of the season that began at `since`; the same if all are. */
export function seenThisSeason(
  seen: Record<string, Seen>,
  since: string | null
): Record<string, Seen> {
  if (since === null) return seen;
  let changed = false;
  const kept: [string, Seen][] = [];
  for (const [code, s] of Object.entries(seen)) {
    const t = thisSeason(s, since);
    if (t !== s) changed = true;
    if (t !== undefined) kept.push([code, t]);
  }
  return changed ? Object.fromEntries(kept) : seen;
}

/**
 * A player's high-water mark from the steps they were seen at (#18): the highest step seen at or
 * after `since` (all, without one), the latest seen of those at it; none if none.
 */
export function highWaterOf(
  seen: Record<string, Seen>,
  since: string | null
): Player['high_water'] {
  let best: Player['high_water'] = null;
  for (const [code, at] of Object.entries(seen)) {
    const step = stepOf(code);
    if (step === undefined || countedFrom(at, since) === undefined) continue;
    if (best === null || step > best.step || (step === best.step && at.last > best.as_of))
      best = { step, code, as_of: at.last };
  }
  return best;
}

/** A player's mark as of a time (#19): its step, its code, and since when they held it. */
export interface MarkAt {
  step: number;
  code: string;
  since: string;
}

/**
 * The mark a player held at `at` (ms; now, without one) this season (#19): the highest step first
 * seen this season at or before it, and when they first reached it; none before any.
 */
export function markAt(
  seen: Record<string, Seen>,
  since: string | null,
  at?: number
): MarkAt | null {
  let best: MarkAt | null = null;
  for (const [code, s] of Object.entries(seen)) {
    const step = stepOf(code);
    const from = countedFrom(s, since);
    if (step === undefined || from === undefined) continue;
    if (at !== undefined && Date.parse(from) > at) continue;
    if (best === null || step > best.step || (step === best.step && from < best.since))
      best = { step, code, since: from };
  }
  return best;
}

/** `seen` with `code` seen from `first` to `last`, each kept the earliest and latest (#19). */
function seenAt(seen: Record<string, Seen>, code: string, first: string, last: string) {
  const was = Object.hasOwn(seen, code) ? seen[code] : undefined;
  const next = {
    first: was === undefined || first < was.first ? first : was.first,
    last: was === undefined || last > was.last ? last : was.last,
  };
  return was !== undefined && was.first === next.first && was.last === next.last
    ? seen
    : withKey(seen, code, next);
}

/** The player `ref` names, by key (#17) or as the owner, with their steps seen merged with `steps`. */
function withSteps(
  state: LoreState,
  key: string,
  steps: Record<string, Seen>,
  at: string
): LoreState {
  const p = Object.hasOwn(state.players, key) ? (state.players[key] as Player) : initialPlayer(at);
  let steps_seen = p.steps_seen;
  // A sighting before the season's start is none of this season's (a reset's): never merged in.
  for (const [code, seen] of Object.entries(steps)) {
    const s = stepOf(code) === undefined ? undefined : thisSeason(seen, state.season.since);
    if (s !== undefined) steps_seen = seenAt(steps_seen, code, s.first, s.last);
  }
  if (steps_seen === p.steps_seen && Object.hasOwn(state.players, key)) return state;
  const high_water = highWaterOf(steps_seen, state.season.since);
  return { ...state, players: withKey(state.players, key, { ...p, steps_seen, high_water }) };
}

/** The place code an event sees its player at, if one (a turn, an arrival, a `/v`, a profile). */
export function sightingOf(e: BusEvent): string | undefined {
  const code = (p: unknown): string | undefined =>
    typeof p === 'object' && p !== null && typeof (p as { code?: unknown }).code === 'string'
      ? (p as { code: string }).code
      : undefined;
  if (e.type === PLAYER_TURN_EVENT) return code(outcomeOf(e)?.place);
  if (e.type === TRAVEL_EVENT) return e['kind'] === 'refused' ? undefined : code(e['place']);
  if (e.type === PROFILE_EVENT) return code(e['location']);
  return undefined;
}

/**
 * A reset of the game seen (#28, docs/game-bots.md §6.1), live or replayed: the season starts at
 * its time, unless the state holds a start as late or later (an older reset never moves it back),
 * and the state is `stale`, holding the season before it. Nothing is dropped, nor any mark drawn
 * again: a rebuild from exports that include the reset (§6.5) makes the season's state.
 */
function reduceReset(state: LoreState, e: BusEvent): LoreState {
  const held = state.season.since;
  if (held !== null && Date.parse(held) >= e.t) return state;
  return { ...state, season: { since: asIso(e.t), stale: true } };
}

/**
 * Each player's high-water mark (#18, docs/game-bots.md §6.1): a turn's place, an arrival, a `/v`
 * or a profile's whereabouts is a step they were seen at, kept by its code with when first and last
 * seen; the mark is the highest seen since the season's start. A sighting before the start is not
 * kept, and a new start drops those before it (a span across it kept from its last: `thisSeason`),
 * then draws every mark again.
 */
function reduceHighWater(state: LoreState, e: BusEvent): LoreState {
  if (e.type === SEASON_EVENT) {
    const since = typeof e['since'] === 'string' ? e['since'] : null;
    if (since === state.season.since) return state;
    const players = Object.fromEntries(
      Object.entries(state.players).map(([k, p]) => {
        const steps_seen = seenThisSeason(p.steps_seen, since);
        return [k, { ...p, steps_seen, high_water: highWaterOf(steps_seen, since) }];
      })
    );
    return { ...state, season: { ...state.season, since }, players };
  }
  if (e.type === RESET_EVENT) return reduceReset(state, e);
  if (e.type === SIGHTINGS_EVENT) return reduceSightings(state, e);
  const code = sightingOf(e);
  if (code === undefined || stepOf(code) === undefined) return state;
  const player = e['player'];
  const key =
    typeof player === 'string' && player !== ''
      ? player
      : e['owner'] === true
        ? ownerKey(state)
        : null;
  if (key === null || key === '') return state;
  const at = asIso(e.t);
  return withSteps(state, key, { [code]: { first: at, last: at } }, at);
}

const sightingsSchema = z.looseObject({
  owner: z.string().nullable().optional(),
  players: z.record(
    z.string(),
    z.object({ steps: z.record(z.string(), z.object({ first: z.string(), last: z.string() })) })
  ),
});

/**
 * A seed's sightings merged (#19): each player's by their id, kept under it, or under the owner's
 * key for the owner's id (the owner's id then known). A player the state keeps by username alone is
 * matched once an event links the name to the id (`relink`), the two then merged.
 */
function reduceSightings(state: LoreState, e: BusEvent): LoreState {
  const r = sightingsSchema.safeParse(e);
  if (!r.success) return state;
  let s = state;
  const owner = r.data.owner ?? null;
  if (owner !== null) s = ownedBy(s, { id: owner }, asIso(e.t));
  for (const [id, p] of Object.entries(r.data.players)) {
    const key = id === owner || id === s.owner.player?.id ? (ownerKey(s) ?? id) : id;
    s = withSteps(s, key, p.steps, asIso(e.t));
  }
  return s;
}

/**
 * The bot's health, as the parser tells each change (src/health.ts): the state, and each outage, from
 * its suspicion to its end, with when it was found down and when its replay began. A suspicion that
 * ended at once is one too: the bot stopped answering for a minute while commands waited.
 */
function reduceHealth(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== HEALTH_EVENT) return state;
  const said = z.enum(HEALTH_STATES).safeParse(e['state']);
  if (!said.success) return state;
  const now = said.data;
  const at = asIso(e.t);
  const was = state.health;
  let outages = [...was.outages];
  const open =
    outages.at(-1)?.end === null ? (outages.pop() as HealthSection['outages'][number]) : undefined;
  if (now === 'up') {
    if (open !== undefined) outages.push({ ...open, end: at });
  } else {
    const o = open ?? { start: at, down: null, replay: null, end: null };
    outages.push({
      ...o,
      down: o.down ?? (now === 'down' ? at : null),
      replay: o.replay ?? (now === 'catching-up' ? at : null),
    });
  }
  outages = outages.slice(-OUTAGES_KEPT);
  const latency = e['latency'];
  return {
    ...state,
    health: {
      state: now,
      since: at,
      reason: typeof e['reason'] === 'string' ? e['reason'] : '',
      latency: typeof latency === 'number' ? latency : was.latency,
      outages,
    },
  };
}

/**
 * The state after `event` (pure): each step's part, then its gains, then nothing kept of a bot it
 * names (`withoutBotsNamed`).
 */
export function reduce(state: LoreState, event: BusEvent): LoreState {
  const [known, e] = keyed(state, event);
  const stepped = STEPS.reduce((s, step) => step(s, e), withNamesFreed(known, e));
  return withoutBotsNamed(withGains(stepped, e), e);
}

/** The state with an event's gains: the owner's drops and level-ups in theirs, another's in theirs. */
function withGains(next: LoreState, e: BusEvent): LoreState {
  const gained = gainsOf(e);
  if (gained === undefined || gained.gains.length === 0) return next;
  const at = asIso(e.t);
  const inv = inventoryOf(next, gained.whose);
  if (inv === undefined) return next;
  let items = inv.items;
  for (const g of gained.gains) {
    const before = own(items, g.item);
    const level = g.level ?? before?.level;
    items = withItem(items, g.item, {
      qty: (before?.qty ?? 0) + g.qty,
      // An item none of: none held, if the inventory was listed whole since.
      exact: before?.exact ?? inv.listed !== null,
      date: at,
      via: g.via,
      rarity: g.rarity === '' ? (before?.rarity ?? null) : g.rarity,
      tags: g.tags,
      ...(level === undefined ? {} : { level }),
    });
  }
  return withInventory(next, gained.whose, { ...inv, items, held: heldOf(items) }, at);
}

export { isId };

/** The owner's key among the players: their id once known, their username until then. */
export const ownerKey = (s: Pick<LoreState, 'owner'>): string | null =>
  s.owner.player === null ? null : keyOfRef(s.owner.player);

/** Whether `who` (a key, an id or a username, any case) names the owner. */
export function isOwner(s: Pick<LoreState, 'owner'>, who: string): boolean {
  return who === s.owner.player?.id || isUsername(s.owner.player, who);
}

/**
 * The key of the player `who` names (an id, or a username in any case): theirs if the state keeps
 * them (by their id, or by the username they are kept by alone), none otherwise.
 */
export function keyIn(s: Pick<LoreState, 'players'>, who: string): string | undefined {
  if (Object.hasOwn(s.players, who)) return who;
  if (isId(who)) return undefined;
  const lower = who.toLowerCase();
  return Object.keys(s.players).find((k) => !isId(k) && k.toLowerCase() === lower);
}

/** The fields of an event before game-bots 0.67.0, which named people by both: refused. */
const OLD_FIELDS = ['playerName', 'playerId', 'toName', 'toId', 'leaderName', 'leaderId'] as const;

/**
 * The player reference in field `field` of `e` (src/player-ref.ts): none when the field is absent
 * or `null`; an error for anything else, a record carrying both an id and a username included.
 */
function refIn(e: BusEvent, field: string): PlayerRef | null {
  const v = e[field];
  if (v === undefined || v === null) return null;
  const r = playerRefSchema.safeParse(v);
  if (!r.success) throw new Error(`${field} is not a player reference (an id, or a username)`);
  return r.data as PlayerRef;
}

/**
 * The state with every record it keeps by `username` alone (any case) kept by `id` instead, now
 * that an event links the two (game-bots 0.67.0: the username swapped for the id): the player,
 * their ban, the day's purchases, their creations and discoveries, the companies' pages; their
 * entry by id wins if both were kept, with every step either was seen at, and the profile picture
 * either saw later.
 */
function relink(s: LoreState, id: string, username: string): LoreState {
  if (username === '' || isId(username)) return s;
  const lower = username.toLowerCase();
  const byName = (rec: Record<string, unknown>): string | undefined =>
    Object.keys(rec).find((k) => !isId(k) && k.toLowerCase() === lower);
  let next = s;
  const k = byName(s.players);
  if (k !== undefined) {
    const named = s.players[k] as Player;
    const byId = Object.hasOwn(s.players, id) ? (s.players[id] as Player) : undefined;
    // Both kept: the later of the two, with every step either was seen at (a seed's, #19).
    let kept = byId === undefined || named.as_of > byId.as_of ? named : byId;
    if (byId !== undefined) {
      const other = kept === named ? byId : named;
      let steps_seen = kept.steps_seen;
      for (const [code, seen] of Object.entries(other.steps_seen))
        steps_seen = seenAt(steps_seen, code, seen.first, seen.last);
      kept = {
        ...kept,
        steps_seen,
        high_water: highWaterOf(steps_seen, s.season.since),
        // Their profile picture as last seen by either (#31).
        picture: laterPicture(kept.picture, other.picture),
      };
    }
    next = { ...next, players: withKey(withoutKey(s.players, k), id, kept) };
  }
  // Their creations and discoveries, kept by their username while their id was not known.
  const creations = linkedAuthors(next.creations, id, username);
  if (creations !== next.creations) next = { ...next, creations };
  const discoveries = linkedDiscoverers(next.discoveries, id, username);
  if (discoveries !== next.discoveries) next = { ...next, discoveries };
  const item_pictures = linkedItemPictures(next.item_pictures, id, username);
  if (item_pictures !== next.item_pictures) next = { ...next, item_pictures };
  const b = byName(s.bans);
  if (b !== undefined) {
    const kept = Object.hasOwn(s.bans, id) ? s.bans[id] : s.bans[b];
    next = { ...next, bans: withKey(withoutKey(s.bans, b), id, kept as Ban) };
  }
  const bought = s.shop.bought;
  const d = byName(bought);
  if (d !== undefined) {
    const kept = Object.hasOwn(bought, id) ? bought[id] : bought[d];
    const moved = withKey(withoutKey(bought, d), id, kept as string[]);
    next = { ...next, shop: { ...next.shop, bought: moved } };
  }
  const companies = linkedPages(next.market.companies, id, username);
  if (companies !== next.market.companies)
    next = { ...next, market: { ...next.market, companies } };
  return next;
}

/** The companies with each page's leader and members known by `username` alone known by `id`. */
function linkedPages(
  all: LoreState['market']['companies'],
  id: string,
  username: string
): LoreState['market']['companies'] {
  const swap = (r: PlayerRef): PlayerRef => (isUsername(r, username) ? { id } : r);
  let next = all;
  for (const [key, c] of Object.entries(all)) {
    const page = c.page;
    if (page === null) continue;
    if (
      !isUsername(page.leader, username) &&
      !page.members.some((m) => isUsername(m.player, username))
    )
      continue;
    next = withKey(next, key, {
      ...c,
      page: {
        ...page,
        leader: swap(page.leader),
        members: page.members.map((m) => ({ ...m, player: swap(m.player) })),
      },
    });
  }
  return next;
}

/** A bot account, as the state knows it: its id, and the usernames it may be kept by. */
interface BotNames {
  id: string;
  usernames: readonly string[];
}

/** Whether the state key `key` (an id, or a username in any case) is the bot `b`'s. */
const isBotKey = (b: BotNames, key: string): boolean =>
  key === b.id || (!isId(key) && b.usernames.some((u) => u.toLowerCase() === key.toLowerCase()));

/** The bot the state key `key` names, if the state knows it to be one. */
function botOfKey(s: LoreState, key: string): BotNames | undefined {
  if (key === '') return undefined;
  if (isId(key)) {
    const b = ownOf(s.bots, key);
    return b === undefined ? undefined : { id: key, usernames: b.usernames };
  }
  for (const [id, b] of Object.entries(s.bots))
    if (isBotKey({ id, usernames: b.usernames }, key)) return { id, usernames: b.usernames };
  return undefined;
}

/**
 * The state with nothing kept of the bot `b` as a player: no record (their level, location, mark,
 * stats, inventory, investments, flow, profile picture), no ban, no shop purchases; a creation, a
 * discovery or an item's picture credited to it kept, credited to no one. The game data its
 * messages showed stays (the catalogue, the places, the recipes, the bestiary), and so do the
 * companies' pages, as the game shows them. Never the owner's.
 */
function withoutBot(s: LoreState, b: BotNames): LoreState {
  if (isOwner(s, b.id) || b.usernames.some((u) => isOwner(s, u))) return s;
  const of = (key: string): boolean => isBotKey(b, key);
  const without = <V>(rec: Record<string, V>): Record<string, V> =>
    Object.keys(rec).some(of)
      ? Object.fromEntries(Object.entries(rec).filter(([k]) => !of(k)))
      : rec;
  const noOne = (r: PlayerRef | null): PlayerRef | null =>
    r !== null && of(keyOfRef(r)) ? null : r;
  let next = s;
  const players = without(s.players);
  if (players !== s.players) next = { ...next, players };
  const bans = without(s.bans);
  if (bans !== s.bans) next = { ...next, bans };
  const bought = without(s.shop.bought);
  if (bought !== s.shop.bought) next = { ...next, shop: { ...next.shop, bought } };
  const creations = withAuthors(s.creations, noOne);
  if (creations !== s.creations) next = { ...next, creations };
  const discoveries = withDiscoverers(s.discoveries, noOne);
  if (discoveries !== s.discoveries) next = { ...next, discoveries };
  const item_pictures = withPicturePlayers(s.item_pictures, noOne);
  if (item_pictures !== s.item_pictures) next = { ...next, item_pictures };
  return next;
}

/** The state with nothing kept of a bot the event names as its player or a gift's receiver. */
function withoutBotsNamed(s: LoreState, e: BusEvent): LoreState {
  if (Object.keys(s.bots).length === 0) return s;
  let next = s;
  for (const field of ['player', 'to']) {
    const key = e[field];
    const b = typeof key === 'string' ? botOfKey(next, key) : undefined;
    if (b !== undefined) next = withoutBot(next, b);
  }
  return next;
}

const botEventSchema = z.looseObject({
  id: z.string().refine(isId),
  usernames: z.array(z.string().min(1)),
});

/**
 * A bot learned (`BOT_EVENT`): kept with every username it was named by, and everything the state
 * kept of it as a player dropped (`withoutBot`).
 */
function reduceBots(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== BOT_EVENT) return state;
  const r = botEventSchema.safeParse(e);
  if (!r.success) return state;
  const { id } = r.data;
  const was = ownOf(state.bots, id);
  const usernames = [...(was?.usernames ?? [])];
  for (const u of r.data.usernames)
    if (!usernames.some((k) => k.toLowerCase() === u.toLowerCase())) usernames.push(u);
  const known =
    was !== undefined && usernames.length === was.usernames.length
      ? state
      : {
          ...state,
          bots: withKey(state.bots, id, { usernames, since: was?.since ?? asIso(e.t) }),
        };
  return withoutBot(known, { id, usernames });
}

/**
 * Every person the state keeps as a player, by their key (an id, or a username), the owner's
 * aside: those of its players, bans and shop purchases, and the creations' authors, discoverers
 * and items' pictures' players. What a sweep for bots looks up.
 */
export function peopleKept(s: LoreState): string[] {
  const keys = new Set([
    ...Object.keys(s.players),
    ...Object.keys(s.bans),
    ...Object.keys(s.shop.bought),
  ]);
  const seen = (r: PlayerRef | null): PlayerRef | null => {
    if (r !== null) keys.add(keyOfRef(r));
    return r;
  };
  withAuthors(s.creations, seen);
  withDiscoverers(s.discoveries, seen);
  withPicturePlayers(s.item_pictures, seen);
  const owner = ownerKey(s);
  if (owner !== null) keys.delete(owner);
  return [...keys];
}

/**
 * The state with the owner known as `ref`, from an event of theirs: their id, once told, replaces
 * a username kept (their records moved to it, `relink`); a username is kept only while no id is.
 */
function ownedBy(s: LoreState, ref: PlayerRef, at: string): LoreState {
  const was = s.owner.player;
  if (ref.id !== undefined) {
    if (was?.id !== undefined) return s;
    const next = { ...s, owner: { ...s.owner, player: ref } };
    return was === null ? next : relink(next, ref.id, was.username);
  }
  if (was !== null) return s;
  return { ...s, owner: { ...s.owner, as_of: at, player: ref } };
}

/** The key a person is kept by: their id, else the username they are kept by, else their username. */
export const keyFor = (s: LoreState, ref: PlayerRef): string =>
  ref.id ?? keyIn(s, ref.username) ?? ref.username;

/**
 * The state and event as the reducers take them (game-bots 0.67.0): an event before it, naming
 * people by both, refused; each person the event names (its player, a gift's receiver) by
 * reference, the owner's known from theirs; and the event's `player` and `to` their key in the
 * state (the owner's, theirs). A rename, and a username identified, move what the state keeps by
 * the username to the id.
 */
function keyed(state: LoreState, e: BusEvent): [LoreState, BusEvent] {
  if (e.type === RENAMED_EVENT) {
    const id = e['playerId'];
    const before = e['previousName'];
    if (typeof id !== 'string' || typeof before !== 'string') return [state, e];
    return [relink(state, id, before), e];
  }
  if (e.type === IDENTIFIED_EVENT) {
    const id = e['id'];
    const username = e['username'];
    if (typeof id !== 'string' || typeof username !== 'string') return [state, e];
    return [relink(state, id, username), e];
  }
  const old = OLD_FIELDS.find((f) => Object.hasOwn(e, f));
  if (old !== undefined)
    throw new Error(`names a player by ${old}, the form before game-bots 0.67.0: not read`);
  if (!Object.hasOwn(e, 'player') && !Object.hasOwn(e, 'to')) return [state, e];
  const player = refIn(e, 'player');
  const to = e.type === GIFT_EVENT ? refIn(e, 'to') : null;
  const at = asIso(e.t);
  let s = state;
  // The owner known from an event of theirs: their id as soon as one tells it.
  if (e['owner'] === true && player !== null) s = ownedBy(s, player, at);
  if (e['toOwner'] === true && to !== null) s = ownedBy(s, to, at);
  const keyOf = (r: PlayerRef | null, mine: boolean): string =>
    mine ? (ownerKey(s) ?? '') : r === null ? '' : keyFor(s, r);
  return [
    s,
    {
      ...e,
      ...(Object.hasOwn(e, 'player') ? { player: keyOf(player, e['owner'] === true) } : {}),
      ...(e.type === GIFT_EVENT ? { to: keyOf(to, e['toOwner'] === true) } : {}),
    },
  ];
}

/** How many items an inventory holds: those of a count above none. */
const heldOf = (items: Record<string, Holding>): number =>
  Object.values(items).filter((h) => h.qty > 0).length;

/** Items with `name` set to `h`, as an own property whatever the name (`__proto__` too). */
function withItem(
  items: Record<string, Holding>,
  name: string,
  h: Holding
): Record<string, Holding> {
  const next = { ...items };
  Object.defineProperty(next, name, {
    value: h,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return next;
}

/**
 * The inventory with `qty` of `item` less, at `at`: none below none, and exact while it was and so
 * many were held. Those lost beyond what it had under that name are kept aside, if the name may be
 * another's too (§6.10): they came out of what that one had.
 */
function without(
  names: ItemNames,
  inv: Inventory,
  item: string,
  qty: number,
  at: string
): Inventory {
  const h = own(inv.items, item);
  const short = Math.max(0, qty - (h?.qty ?? 0));
  const next =
    h === undefined
      ? inv
      : {
          ...inv,
          items: withItem(inv.items, item, {
            ...h,
            qty: Math.max(0, h.qty - qty),
            exact: h.exact && h.qty >= qty,
            date: at,
          }),
        };
  if (short === 0 || !isPaired(names, item)) return next;
  const was = ownOf(next.aside ?? {}, item);
  const owed = (was?.owed ?? 0) + short;
  return { ...next, aside: withKey(next.aside ?? {}, item, { told: was?.told ?? null, owed }) };
}

/** The inventory once the bot said, at `at`, how many of `item` are held (§6.10). */
const toldOf = (names: ItemNames, inv: Inventory, item: string, at: string): Inventory =>
  isPaired(names, item)
    ? { ...inv, aside: withKey(inv.aside ?? {}, item, { told: at, owed: 0 }) }
    : inv;

/** A player's inventory: the owner's, the state's own; another's, theirs, if the state knows them. */
function inventoryOf(s: LoreState, whose: Whose): Inventory | undefined {
  return whose.owner ? s.inventory : playerOf(s, whose.player)?.inventory;
}

/** The state with a player's inventory `inv`, changed at `at`. */
function withInventory(s: LoreState, whose: Whose, inv: Inventory, at: string): LoreState {
  if (whose.owner) return { ...s, owner: { ...s.owner, as_of: at }, inventory: inv };
  const p = playerOf(s, whose.player);
  if (p === null) return s;
  return { ...s, players: { ...s.players, [whose.player]: { ...p, as_of: at, inventory: inv } } };
}

const placeItem = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  level: z.object({ low: z.number(), high: z.number() }).nullable(),
});
const placeOf = z.object({ name: z.string(), code: z.string() });
/** What a move event says (the parser's `loregame.travel`). */
const travelSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  kind: z.enum(['arrived', 'here', 'refused']),
  place: placeOf,
  consumed: z.array(placeItem).optional(),
  exits: z.array(placeOf.extend({ locked: z.boolean() })).optional(),
  requirements: z
    .looseObject({
      guardians: z.array(z.string()).optional(),
      met: z.array(z.string()).nullable().optional(),
    })
    .nullable()
    .optional(),
});
/** What a requirements event says (the parser's `loregame.requirements`). */
const requirementsSchema = z.looseObject({
  place: placeOf,
  level: z.number().nullable(),
  items: z.array(placeItem),
  guardians: z.array(z.string()).optional(),
  met: z.array(z.string()).nullable().optional(),
});

/** A place as the state keeps it. */
type PlaceState = LoreState['places'][string];

/** A place the state knows, or one it knows nothing of yet, by its name. */
function placeIn(s: LoreState, place: { name: string; code: string }): PlaceState {
  const was = Object.hasOwn(s.places, place.code) ? s.places[place.code] : undefined;
  return (
    was ?? {
      name: place.name,
      level: null,
      items: [],
      guardians: [],
      exits: [],
      as_of: '',
      requirements_as_of: null,
      media: [],
    }
  );
}

/**
 * The state after a move or a place (docs/game-bots.md §5.9): a player arrived at a place, or told
 * where they are, is there (`location`, exact), and an arrival takes from their inventory the items
 * entering consumed, as the bot lists them, one each; a place's requirements, wherever the bot
 * states them, and where one can go from it, are the game's (`places`). Entering takes the place's
 * items whichever way one comes, up or down [M]: what an arrival consumed is what the place takes
 * now, none if it consumed none. A guardian a place asks is one made at another, by anyone
 * (`guardians`): a refusal or a `/requisiti` tells which are made, an arrival that all were. A
 * statement of requirements older than those held (`requirements_as_of`: a seed's, from the
 * exports) is not taken.
 */
function reducePlaces(state: LoreState, e: BusEvent): LoreState {
  const at = asIso(e.t);
  if (e.type === REQUIREMENTS_EVENT) {
    const r = requirementsSchema.safeParse(e);
    if (!r.success) return state;
    const { place, level, items, guardians, met } = r.data;
    const was = placeIn(state, place);
    if (was.requirements_as_of !== null && was.requirements_as_of > at) return state;
    const asked = guardians ?? [];
    return {
      ...state,
      places: {
        ...state.places,
        [place.code]: {
          ...was,
          name: place.name,
          level,
          items,
          guardians: asked,
          as_of: was.as_of > at ? was.as_of : at,
          requirements_as_of: at,
        },
      },
      // The guardians made, by anyone [M], where the block is split: codes, no key of Object's.
      ...(met === null || met === undefined || asked.length === 0
        ? {}
        : {
            guardians: {
              ...state.guardians,
              ...Object.fromEntries(asked.map((g) => [g, met.includes(g)])),
            },
          }),
    };
  }
  if (e.type !== TRAVEL_EVENT) return state;
  const r = travelSchema.safeParse(e);
  if (!r.success || r.data.player === '') return state;
  const d = r.data;
  let s = state;
  // The guardians made, by anyone [M]: a refusal tells, of those its place asks, which are
  // ("Hai già:") and which not yet ("Ti serve:"); an arrival, that all the place asked were.
  const asked =
    d.kind === 'refused'
      ? (d.requirements?.guardians ?? [])
      : d.kind === 'arrived'
        ? placeIn(s, d.place).guardians
        : [];
  const met = d.kind === 'refused' ? d.requirements?.met : asked;
  if (asked.length > 0 && met !== null && met !== undefined)
    // Codes, as the bot writes them (`[A-Z]+\d*`): no key of Object's.
    s = {
      ...s,
      guardians: {
        ...s.guardians,
        ...Object.fromEntries(asked.map((g) => [g, met.includes(g)])),
      },
    };
  if (d.kind === 'refused') return s;
  if (d.kind === 'here' && d.exits !== undefined) {
    const was = placeIn(s, d.place);
    s = {
      ...s,
      places: {
        ...s.places,
        [d.place.code]: {
          ...was,
          name: d.place.name,
          exits: d.exits.map((x) => ({ name: x.name, code: x.code })),
          as_of: at,
        },
      },
    };
  }
  if (d.kind === 'arrived') {
    const was = placeIn(s, d.place);
    s = {
      ...s,
      places: {
        ...s.places,
        [d.place.code]: {
          ...was,
          name: d.place.name,
          items: d.consumed ?? [],
          as_of: at,
          requirements_as_of: at,
        },
      },
    };
  }
  const p = playerOf(s, d.player) ?? initialPlayer(at);
  s = {
    ...s,
    players: {
      ...s.players,
      [d.player]: {
        ...p,
        as_of: at,
        stats: placed(p.stats, { name: d.place.name, code: d.place.code }, at),
      },
    },
  };
  const consumed = d.consumed ?? [];
  if (consumed.length === 0) return s;
  const whose: Whose = d.owner ? { owner: true } : { owner: false, player: d.player };
  let inv = inventoryOf(s, whose);
  if (inv === undefined) return s;
  // One taken of each; an item the state held none of leaves its count at none, and not exact.
  for (const c of consumed) inv = without(s.names, inv, c.item, 1, at);
  return withInventory(s, whose, { ...inv, held: heldOf(inv.items) }, at);
}

/** What a gift event says (the parser's `loregame.gift`). */
const giftSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  kind: z.enum(['item', 'coins']),
  to: z.string(),
  toOwner: z.boolean(),
  item: z.string().optional(),
  qty: z.number().optional(),
  rarity: z.string().optional(),
  tags: z.array(z.string()).optional(),
  level: z.object({ low: z.number(), high: z.number() }).nullable().optional(),
  coins: z.number().optional(),
});

/**
 * The state after a gift (docs/game-bots.md §5.10): the items leave the giver's inventory and
 * reach the receiver's, or the coins the one's coins and the other's; the receiver known by their
 * name whatever its case (the giver types it), a player first heard of so.
 */
function reduceGift(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== GIFT_EVENT) return state;
  const r = giftSchema.safeParse(e);
  if (!r.success) return state;
  const d = r.data;
  const at = asIso(e.t);
  let s = state;
  const named = (n: string): string =>
    Object.keys(s.players).find((k) => k.toLowerCase() === n.toLowerCase()) ?? n;
  const giver: Whose | undefined = d.owner
    ? { owner: true }
    : d.player === ''
      ? undefined
      : { owner: false, player: named(d.player) };
  const receiver: Whose = d.toOwner ? { owner: true } : { owner: false, player: named(d.to) };
  for (const w of [giver, receiver])
    if (w !== undefined && !w.owner && playerOf(s, w.player) === null)
      s = { ...s, players: { ...s.players, [w.player]: initialPlayer(at) } };
  /** A player's coins moved by `n`, their stats' (the owner's, by their name once known). */
  const coins = (w: Whose, n: number): void => {
    const key = w.owner ? ownerKey(s) : w.player;
    const p = key === null ? null : playerOf(s, key);
    if (p === null || key === null) return;
    const stats = move(p.stats, 'coins', (v) => Number(v) + n, true, at);
    s = { ...s, players: { ...s.players, [key]: { ...p, as_of: at, stats } } };
  };
  if (d.kind === 'coins') {
    const n = d.coins ?? 0;
    if (giver !== undefined) coins(giver, -n);
    coins(receiver, n);
    return s;
  }
  if (d.item === undefined || d.qty === undefined) return s;
  const item = d.item;
  const n = d.qty;
  if (giver !== undefined) {
    s = used(s, giver, item, at, n);
  }
  const inv = inventoryOf(s, receiver);
  if (inv === undefined) return s;
  const h = own(inv.items, item);
  const items = withItem(inv.items, item, {
    qty: (h?.qty ?? 0) + n,
    exact: h?.exact ?? inv.listed !== null,
    date: at,
    via: 'gift',
    rarity: d.rarity ?? h?.rarity ?? null,
    tags: d.tags ?? h?.tags ?? [],
    ...(d.level === undefined ? {} : { level: d.level }),
  });
  return withInventory(s, receiver, { ...inv, items, held: heldOf(items) }, at);
}

/** What a neutrality event says (the parser's `loregame.neutral`). */
const neutralSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  kind: z.enum(['neutralized', 'restored']),
});

/** A player's effects, as their stats hold them. */
type Effect = { name: string; until: string | null };

/**
 * The state after a neutrality (docs/game-bots.md §5.9): a ticket used is gone from its player's
 * inventory, and adds 10 hours to their "Neutralizzato" (from now, if none held); its end, told the
 * owner alone, takes it off, and a player in a neutral place is back in their faction's ladder, at
 * the same step [M]: there, not exactly (their next turn tells).
 */
/** `record` with `key` set to `value`, as an own property whatever the key (players name things). */
function withKey<V>(record: Record<string, V>, key: string, value: V): Record<string, V> {
  const next = { ...record };
  Object.defineProperty(next, key, { value, enumerable: true, writable: true, configurable: true });
  return next;
}

/** `record` without `key`. */
function withoutKey<V>(record: Record<string, V>, key: string): Record<string, V> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

/** `record[key]`, if it is its own. */
const ownOf = <V>(record: Record<string, V>, key: string): V | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

const quoteSchema = z.object({
  company: z.string(),
  value: z.number(),
  change: z.number(),
  pct: z.number(),
  direction: z.enum(['up', 'down', 'flat']),
});
const marketSchema = z.looseObject({
  via: z.enum(['update', 'forced', 'listing']),
  quotes: z.array(quoteSchema),
});
const whoseSchema = z.looseObject({ player: z.string(), owner: z.boolean() });
const investmentsSchema = whoseSchema.extend({
  positions: z.array(
    z.object({ company: z.string(), invested: z.number(), value: z.number(), pct: z.number() })
  ),
});
const investSchema = whoseSchema.extend({
  company: z.string(),
  invested: z.number(),
  entry: z.number(),
  coins: z.number(),
});
const cashoutSchema = whoseSchema.extend({
  all: z.boolean(),
  positions: z.array(
    z.object({
      company: z.string(),
      amount: z.number(),
      cashed: z.number(),
      left: z.number().nullable(),
    })
  ),
});
const pageEventSchema = z.looseObject({
  name: z.string(),
  size: z.number(),
  max: z.number(),
  leader: playerRefSchema,
  power: z.number(),
  members: z.array(
    z.object({ player: playerRefSchema, faction: z.string(), level: z.number(), power: z.number() })
  ),
  value: z.number(),
  profile: z.string().nullable(),
});

/** The state's companies, as `src/companies.ts` works on them. */
const companiesOf = (s: LoreState): Companies => ({
  companies: s.market.companies,
  gone: s.market_history.gone,
  series: s.market_history.series,
});

/** The state with `c`'s companies, changed at `at`. */
const withCompanies = (s: LoreState, c: Companies, at: string | null): LoreState => ({
  ...s,
  market: { ...s.market, as_of: at ?? s.market.as_of, companies: c.companies },
  market_history: { series: c.series, gone: c.gone },
});

/**
 * The state after the market (docs/game-bots.md §5.11): each company (`src/companies.ts`: an id,
 * renames followed, those not quoted gone) its latest value and its series, from every update and
 * market listed, anyone's, each a whole listing; an update of the bot's own checked against the
 * schedule its times teach (one off it is out of turn, `forced`; the ones a jump skipped, missed);
 * a company's page; and a player's investments, by company id, as a listing shows them (all of
 * them, then), an investment and a withdrawal tell, with their coins (an investment says what is
 * left, exactly; a withdrawal adds what it cashed).
 */
function reduceMarket(state: LoreState, e: BusEvent): LoreState {
  const at = asIso(e.t);
  if (e.type === MARKET_EVENT) {
    const r = marketSchema.safeParse(e);
    if (!r.success) return state;
    let via: Via = r.data.via;
    let { schedule } = state.market;
    let c = companiesOf(state);
    if (via === 'update') {
      const next = scheduled(schedule, e.t);
      schedule = next.schedule;
      if (!next.on) via = 'forced';
      // The schedule moved (the bot's clock did): the update that started it was on it after all.
      const moved = next.moved;
      if (moved !== undefined) {
        const relabel = <T extends { via: Via }>(x: T, t: string): T =>
          t === moved && x.via === 'forced' ? { ...x, via: 'update' } : x;
        c = {
          ...c,
          series: Object.fromEntries(
            Object.entries(c.series).map(([id, points]) => [id, points.map((x) => relabel(x, x.t))])
          ),
          companies: Object.fromEntries(
            Object.entries(c.companies).map(([id, co]) => [
              id,
              co.quote === null ? co : { ...co, quote: relabel(co.quote, co.quote.as_of) },
            ])
          ),
        };
      }
    }
    // Every listing is the market's whole: a company it does not quote is gone.
    c = quoted(c, r.data.quotes, at, via, true, state.market.as_of);
    const latest =
      state.market.as_of !== null && Date.parse(state.market.as_of) > e.t ? state.market.as_of : at;
    const next = withCompanies(state, c, latest);
    return { ...next, market: { ...next.market, schedule } };
  }
  if (e.type === COMPANY_EVENT) {
    const r = pageEventSchema.safeParse(e);
    if (!r.success) return state;
    const { name, ...page } = r.data;
    const { size, max, power, value, profile } = page;
    // The page kept names its people by reference, as the event does (game-bots 0.67.0).
    const leader = page.leader as PlayerRef;
    const members = page.members.map(({ player, faction, level, power: p }) => ({
      player: player as PlayerRef,
      faction,
      level,
      power: p,
    }));
    return withCompanies(
      state,
      paged(companiesOf(state), name, { size, max, leader, power, members, value, profile }, at),
      null
    );
  }
  if (e.type !== INVESTMENTS_EVENT && e.type !== INVEST_EVENT && e.type !== CASHOUT_EVENT)
    return state;
  const w = whoseSchema.safeParse(e);
  if (!w.success || (!w.data.owner && w.data.player === '')) return state;
  const key = w.data.owner ? ownerKey(state) : (keyIn(state, w.data.player) ?? w.data.player);
  if (key === null) return state;
  let c = companiesOf(state);
  /** The id of the company the answer names: a new one if none fits. */
  const company = (name: string): string => {
    const made = idOf(c, name, at);
    c = made.companies;
    return made.id;
  };
  const p = playerOf(state, key) ?? initialPlayer(at);
  let { investments, stats } = p;
  if (e.type === INVESTMENTS_EVENT) {
    const r = investmentsSchema.safeParse(e);
    if (!r.success) return state;
    // The listing is every one open: the others are gone.
    investments = {};
    for (const x of r.data.positions) {
      const id = company(x.company);
      const was = ownOf(p.investments, id);
      investments = withKey(investments, id, {
        invested: x.invested,
        entry: was !== undefined && was.invested === x.invested ? was.entry : null,
        value: x.value,
        as_of: at,
      });
    }
  } else if (e.type === INVEST_EVENT) {
    const r = investSchema.safeParse(e);
    if (!r.success) return state;
    investments = withKey(investments, company(r.data.company), {
      invested: r.data.invested,
      entry: r.data.entry,
      value: r.data.invested,
      as_of: at,
    });
    stats = set(stats, 'coins', r.data.coins, true, at);
  } else {
    const r = cashoutSchema.safeParse(e);
    if (!r.success) return state;
    for (const x of r.data.positions) {
      const id = company(x.company);
      const was = ownOf(investments, id);
      investments =
        x.left === null
          ? withoutKey(investments, id)
          : withKey(investments, id, {
              invested:
                was?.invested === null || was === undefined
                  ? null
                  : Math.max(0, was.invested - x.amount),
              entry: was?.entry ?? null,
              value: x.left,
              as_of: at,
            });
      stats = move(stats, 'coins', (v) => Number(v) + x.cashed, true, at);
    }
    if (r.data.all) investments = {};
  }
  return {
    ...withCompanies(state, c, null),
    players: withKey(state.players, key, { ...p, as_of: at, investments, stats }),
  };
}

function reduceNeutral(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== NEUTRAL_EVENT) return state;
  const r = neutralSchema.safeParse(e);
  if (!r.success || r.data.player === '') return state;
  const d = r.data;
  const at = asIso(e.t);
  let s = state;
  if (playerOf(s, d.player) === null)
    s = { ...s, players: { ...s.players, [d.player]: initialPlayer(at) } };
  const p = playerOf(s, d.player) as Player;
  const effects = (v: unknown): Effect[] =>
    (Array.isArray(v) ? (v as Effect[]) : []).filter((f) => f.name !== NEUTRAL_EFFECT);
  let stats = p.stats;
  if (d.kind === 'neutralized') {
    const held = Object.hasOwn(stats, 'effects') ? stats['effects']?.value : undefined;
    const was = (Array.isArray(held) ? (held as Effect[]) : []).find(
      (f) => f.name === NEUTRAL_EFFECT && f.until !== null && Date.parse(f.until) > e.t
    );
    const until = asIso(
      Math.max(e.t, was === undefined ? e.t : Date.parse(was.until as string)) + NEUTRAL_MS
    );
    stats = move(
      stats,
      'effects',
      (v) => [...effects(v), { name: NEUTRAL_EFFECT, until }],
      true,
      at
    );
  } else {
    stats = move(stats, 'effects', effects, true, at);
    const location = Object.hasOwn(stats, 'location') ? stats['location'] : undefined;
    const here = location?.value as { code?: unknown } | null | undefined;
    const step = typeof here?.code === 'string' ? ladderOf(here.code) : undefined;
    const alignment = Object.hasOwn(stats, 'alignment') ? stats['alignment']?.value : undefined;
    const ladder = alignment === 'Bene' ? 'B' : alignment === 'Male' ? 'M' : undefined;
    if (step?.ladder === 'N')
      stats = move(
        stats,
        'location',
        (v) => {
          if (ladder === undefined) return v;
          const code = `${ladder}${step.step}`;
          return { name: Object.hasOwn(s.places, code) ? s.places[code]?.name : null, code };
        },
        false,
        at
      );
  }
  s = { ...s, players: { ...s.players, [d.player]: { ...p, as_of: at, stats } } };
  if (d.kind !== 'neutralized') return s;
  const whose: Whose = d.owner ? { owner: true } : { owner: false, player: d.player };
  const inv = inventoryOf(s, whose);
  const h = inv === undefined ? undefined : own(inv.items, NEUTRAL_TICKET);
  if (inv === undefined || h === undefined) return s;
  const items = withItem(inv.items, NEUTRAL_TICKET, {
    ...h,
    qty: Math.max(0, h.qty - 1),
    exact: h.exact && h.qty > 0,
    date: at,
  });
  return withInventory(s, whose, { ...inv, items, held: heldOf(items) }, at);
}

/** A `/usa` answered with a picture (#33, src/item-pictures.ts): its item's entry, to fetch. */
function reduceUses(state: LoreState, e: BusEvent): LoreState {
  const links = nameLinksOf(state.names);
  const item_pictures = withUse(state.item_pictures, e, state.catalogue, (n) => nameNow(links, n));
  return item_pictures === state.item_pictures ? state : { ...state, item_pictures };
}

/**
 * A picture fetched (or recorded without its bytes) for an entity (src/media.ts): added to its list,
 * newest last; a place it shows is known by its name from then on, if it was not.
 */
function reduceMedia(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== MEDIA_EVENT) return state;
  const m = mediaEventSchema.safeParse(e);
  if (!m.success) return state;
  const { key, name, media } = m.data;
  if (m.data.entity === 'guardian') {
    const bestiary = withGuardianMedia(state.bestiary, key, media);
    return bestiary === state.bestiary ? state : { ...state, bestiary };
  }
  if (m.data.entity === 'item') {
    // An item made usable's (#33), with who used it or made it usable (`keyed`: a key).
    const by = e['player'];
    const player = typeof by === 'string' && by !== '' ? refOfKey(by) : null;
    // A use's shown through a link preview (#36): its URL, none if not told.
    const url = e['url'];
    const preview = url === null || typeof url === 'string' ? { url } : {};
    const item_pictures = withItemPicture(state.item_pictures, key, { player, media, ...preview });
    return item_pictures === state.item_pictures ? state : { ...state, item_pictures };
  }
  if (m.data.entity === 'story') {
    const creations = withCreationMedia(state.creations, key, media);
    return creations === state.creations ? state : { ...state, creations };
  }
  if (m.data.entity === 'player') {
    // A player's profile picture (#31): theirs as the state keeps them now, the owner's included;
    // none for a player it does not keep.
    const k = (isOwner(state, key) ? ownerKey(state) : keyIn(state, key)) ?? undefined;
    const p = k === undefined ? undefined : ownOf(state.players, k);
    if (p === undefined || k === undefined) return state;
    const picture = withProfileMedia(p.picture, media);
    return picture === p.picture
      ? state
      : { ...state, players: withKey(state.players, k, { ...p, picture }) };
  }
  const was = placeIn(state, { name, code: key });
  const next = withMedia(was.media, media);
  if (next.length === was.media.length) return state;
  return { ...state, places: { ...state.places, [key]: { ...was, media: next } } };
}

/** The entry of a picture kept, by its id, of whichever entity: none if no entity has it. */
export function mediaEntryOf(s: LoreState, id: string): MediaEntry | undefined {
  const pictured = Object.values(s.players).flatMap((p) => (p.picture === null ? [] : [p.picture]));
  for (const p of [...Object.values(s.places), ...Object.values(s.bestiary), ...pictured]) {
    const found = p.media.find((m) => m.id === id);
    if (found !== undefined) return found;
  }
  for (const c of Object.values(s.creations)) {
    const found = c.media?.find((m) => m.id === id);
    if (found !== undefined) return found;
  }
  return itemMediaOf(s.item_pictures).find((m) => m.id === id);
}

/** Every place the state knows of, by code. */
export const placesOf = (s: LoreState): LoreState['places'] => s.places;

/**
 * The market now (docs/game-bots.md §5.11): the companies there are, by id, each its name and
 * latest value; and the bot's updates: the last on schedule, the interval learned, when the next is
 * due, and those missed.
 */
export function marketNow(s: LoreState): {
  as_of: string | null;
  companies: Record<string, { name: string } & Partial<Company['quote'] & object>>;
  schedule: LoreState['market']['schedule'] & { next: string | null };
} {
  const { last, period_min } = s.market.schedule;
  const next =
    last === null || period_min === null
      ? null
      : new Date(Date.parse(last) + period_min * 60_000).toISOString();
  return {
    as_of: s.market.as_of,
    companies: Object.fromEntries(
      Object.entries(s.market.companies).map(([id, c]) => [
        id,
        { name: c.name, ...(c.quote ?? {}) },
      ])
    ),
    schedule: { ...s.market.schedule, next },
  };
}

/**
 * Each company's values through time, by id, those there are (and those gone, with `gone`; one if
 * named: its id, or a name it has or had), oldest first, from `since` to `until` (ISO, both
 * included; all without); with its name and when it was gone, if it is (`gone`, none if not).
 */
export function marketHistory(
  s: LoreState,
  o: { company?: string; since?: string; until?: string; gone?: boolean } = {}
): Record<string, { name: string; gone: string | null; points: Point[] }> {
  const from = o.since === undefined ? -Infinity : Date.parse(o.since);
  const to = o.until === undefined ? Infinity : Date.parse(o.until);
  const c = companiesOf(s);
  const all: [string, { name: string; gone: string | null; points: Point[] }][] = [
    ...Object.entries(c.series).map(
      ([id, points]): [string, { name: string; gone: string | null; points: Point[] }] => [
        id,
        {
          name: (Object.hasOwn(c.companies, id) ? c.companies[id]?.name : undefined) ?? id,
          gone: null,
          points,
        },
      ]
    ),
    ...(o.gone === true || o.company !== undefined
      ? Object.entries(c.gone).map(
          ([id, g]): [string, { name: string; gone: string | null; points: Point[] }] => [
            id,
            { name: g.name, gone: g.gone, points: g.points },
          ]
        )
      : []),
  ];
  const named =
    o.company === undefined
      ? undefined
      : all.some(([id]) => id === o.company)
        ? o.company
        : (companyOf(c, o.company) ??
          Object.keys(c.gone).find((id) => c.gone[id]?.names.some((n) => n.name === o.company)));
  const out: Record<string, { name: string; gone: string | null; points: Point[] }> = {};
  for (const [id, h] of all) {
    if (o.company !== undefined && id !== named) continue;
    Object.defineProperty(out, id, {
      value: {
        ...h,
        points: h.points.filter((p) => Date.parse(p.t) >= from && Date.parse(p.t) <= to),
      },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

/** A player's investment, as `investmentsOf` gives it. */
export type MarketHolding = Player['investments'][string] & { company: string; now: number | null };

/**
 * A player's open investments (the owner's unless named), by company id, each with the company's
 * name and what it is worth at its latest value (`now`: what is invested, times that value over
 * the one it was entered at; none without both); null for a player the state does not know.
 */
export function investmentsOf(s: LoreState, player?: string): Record<string, MarketHolding> | null {
  const name = keyOfQuery(s, player);
  const p = name === null ? null : playerOf(s, name);
  if (p === null) return null;
  const out: Record<string, MarketHolding> = {};
  for (const [id, x] of Object.entries(p.investments)) {
    const co = Object.hasOwn(s.market.companies, id) ? s.market.companies[id] : undefined;
    const was = Object.hasOwn(s.market_history.gone, id) ? s.market_history.gone[id] : undefined;
    const value = co?.quote?.value;
    const now =
      x.invested === null || x.entry === null || x.entry === 0 || value === undefined
        ? null
        : Math.round((x.invested * value) / x.entry);
    Object.defineProperty(out, id, {
      value: { company: co?.name ?? was?.name ?? id, ...x, now },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

/** Whether a guardian has been made at the place `code`, by anyone; none if never told. */
export const guardianMade = (s: LoreState, code: string): boolean | null =>
  Object.hasOwn(s.guardians, code) ? (s.guardians[code] ?? null) : null;

/** What an inventory listing event says (the parser's `loregame.inventory`). */
const listingSchema = z.looseObject({
  chat: z.string(),
  player: z.string(),
  owner: z.boolean(),
  filter: z.string().nullable(),
  items: z.array(
    z.object({
      item: z.string(),
      qty: z.number(),
      rarity: z.string(),
      tags: z.array(z.string()),
      level: z.object({ low: z.number(), high: z.number() }).nullable(),
    })
  ),
  cut: z.boolean(),
  page: z.object({ first: z.boolean(), last: z.boolean() }).nullable(),
  message: z.string().nullable(),
});

/**
 * The state after an inventory listing, or a page of one (docs/game-bots.md §5.8): each item it
 * lists held exactly as it says. Its pages are read in turn, from the first, as its buttons turn
 * them (one at a time, so reaching the last saw them all; one without buttons is a page alone): with
 * the last, the listing is whole, and the inventory is it alone, every item exact, those it does not
 * list gone; an item held exactly that it says otherwise is a mismatch (`stats_drift`, `inventory`).
 * A filtered listing (`/i <text>`), a page whose buttons are not known (an export, a shell before
 * MegaBotTron1999 0.1.47), a chain whose first page was
 * not read, or an item cut between two pages, is a part: exact for what it lists, and no more. An
 * empty inventory has no pages: it is whole.
 */
function reduceListing(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== INVENTORY_EVENT) return state;
  const r = listingSchema.safeParse(e);
  if (!r.success || r.data.player === '') return state;
  const d = r.data;
  const at = asIso(e.t);
  const whose: Whose = d.owner ? { owner: true } : { owner: false, player: d.player };
  let s = state;
  if (playerOf(s, d.player) === null)
    s = { ...s, players: { ...s.players, [d.player]: initialPlayer(at) } };
  const p = playerOf(s, d.player) as Player;
  const inv = inventoryOf(s, whose) as Inventory;
  let page: Record<string, Holding> = {};
  for (const i of d.items)
    page = withItem(page, i.item, {
      qty: i.qty,
      exact: true,
      date: at,
      via: 'listing',
      rarity: i.rarity,
      tags: i.tags,
      level: i.level,
    });
  let { items, aside } = inv;
  for (const [name, h] of Object.entries(page)) {
    items = withItem(items, name, h);
    if (isPaired(s.names, name)) aside = withKey(aside ?? {}, name, { told: at, owed: 0 });
  }
  // The pages of a whole listing, from its first.
  let listing = p.listing;
  const paged = d.filter === null && d.page !== null && d.message !== null;
  if (paged && d.page?.first === true)
    listing = { chat: d.chat, message: d.message as string, items: page, cut: d.cut };
  else if (paged && listing?.chat === d.chat && listing.message === d.message) {
    let all = listing.items;
    for (const [name, h] of Object.entries(page)) all = withItem(all, name, h);
    listing = { ...listing, items: all, cut: listing.cut || d.cut };
  } else if (paged) listing = null;
  const empty = d.filter === null && d.page === null && d.items.length === 0 && !d.cut;
  const whole = empty
    ? page
    : paged && d.page?.last === true && listing !== null && !listing.cut
      ? listing.items
      : undefined;
  let found: StatDrift[] = [];
  let listed = inv.listed;
  if (whole !== undefined) {
    // An item renamed since it was last held is no mismatch (§6.10).
    const links = nameLinksOf(s.names);
    const said = joinedInventory(links, { held: 0, listed: at, items: whole }).items;
    found = inventoryDrift(joinedInventory(links, inv), said, at);
    items = whole;
    // It names every item there is, by the name it has now.
    aside = undefined;
    listed = at;
    listing = null;
  }
  const kept = { held: heldOf(items), items, listed, ...(aside === undefined ? {} : { aside }) };
  const next = withInventory(s, whose, kept, at);
  const after = playerOf(next, d.player) as Player;
  return {
    ...next,
    players: {
      ...next.players,
      [d.player]: {
        ...after,
        listing: whole === undefined ? listing : null,
        stats_drift:
          found.length === 0
            ? after.stats_drift
            : [...after.stats_drift, ...found].slice(-STATS_DRIFT_KEPT),
      },
    },
  };
}

/**
 * The items held exactly (or known none of, the inventory listed whole since) that a whole listing
 * says otherwise of: one mismatch, `inventory`, the counts each expected and said.
 */
function inventoryDrift(inv: Inventory, whole: Record<string, Holding>, at: string): StatDrift[] {
  const expected: Record<string, number> = {};
  const said: Record<string, number> = {};
  const names = new Set([
    ...Object.keys(inv.items),
    ...(inv.listed === null ? [] : Object.keys(whole)),
  ]);
  for (const name of names) {
    const was = own(inv.items, name);
    if (was !== undefined && !was.exact) continue;
    if (was === undefined && inv.listed === null) continue;
    const now = own(whole, name)?.qty ?? 0;
    const then = was?.qty ?? 0;
    if (now === then) continue;
    Object.defineProperty(expected, name, { value: then, enumerable: true });
    Object.defineProperty(said, name, { value: now, enumerable: true });
  }
  return Object.keys(expected).length === 0 ? [] : [{ stat: 'inventory', expected, said, at }];
}

/**
 * A holder of an item, as `state.holders` answers: who, by reference (src/player-ref.ts: showing
 * their username is the caller's), how many, and whether exactly.
 */
export interface Holder {
  /** None only for the owner, while the state knows neither their id nor their username. */
  player: PlayerRef | null;
  qty: number;
  exact: boolean;
}

/**
 * The key of the player a query names (an id, or a username in any case), the owner's if none:
 * theirs if the state keeps them, else the name as given.
 */
export function keyOfQuery(s: LoreState, player?: string): string | null {
  if (player === undefined || isOwner(s, player)) return ownerKey(s);
  return keyIn(s, player) ?? player;
}

/** Every player the state knows of, by reference: the owner first (if known), then the others. */
export function playersKnown(s: LoreState): PlayerRef[] {
  const owner = ownerKey(s);
  const others = Object.keys(s.players)
    .filter((key) => key !== owner)
    .map(refOfKey);
  return s.owner.player === null ? others : [s.owner.player, ...others];
}

/** Who holds an item, by its name, as the state knows: each player (the owner too) and how many. */
export function holdersOf(s: LoreState, item: string): Holder[] {
  const out: Holder[] = [];
  const mine = own(s.inventory.items, item);
  if (mine !== undefined && mine.qty > 0)
    out.push({ player: s.owner.player, qty: mine.qty, exact: mine.exact });
  for (const [key, p] of Object.entries(s.players)) {
    if (key === ownerKey(s)) continue;
    const h = own(p.inventory.items, item);
    if (h !== undefined && h.qty > 0)
      out.push({ player: refOfKey(key), qty: h.qty, exact: h.exact });
  }
  return out.sort((a, b) => b.qty - a.qty);
}

/** A player's inventory, the owner's unless named; null for a player the state does not know. */
export function inventoryOfPlayer(s: LoreState, player?: string): Inventory | null {
  const inv =
    player === undefined || isOwner(s, player) ? s.inventory : playerOf(s, player)?.inventory;
  if (inv?.aside === undefined) return inv ?? null;
  // What is kept aside is the joining's, no answer.
  const { aside: _, ...held } = inv;
  return held;
}

const shopListingSchema = z.looseObject({
  player: z.string(),
  sagra: z.string().nullable(),
  items: z.array(shopItemSchema.extend({ bought: z.boolean() })),
});

/** Whether two lists of the shop's items are the same, in the same order. */
const sameItems = (a: LoreState['shop']['items'], b: LoreState['shop']['items']): boolean =>
  a.length === b.length && a.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i]));

/**
 * A shop listing (§5.12): the day's items, the same for every player, as last told; the items its
 * player has bought that day, apart; and every item seen on sale. A listing of a day before the
 * one kept (told late) changes nothing.
 */
const listedSchema = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  level: z.object({ low: z.number(), high: z.number() }).nullable(),
});
/**
 * What a generator's event says (the parser's `loregame.generated`). A recipe's `gained` is what it
 * makes, never what its author received, and its `used` what it takes, which its creation does not
 * consume (§5.14).
 */
export const generatedSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  kind: z.enum(FLOW_KINDS),
  name: z.string().nullable(),
  code: z.string().nullable(),
  gained: listedSchema.nullable(),
  used: z.array(listedSchema).optional(),
  tags: z.array(z.string()).optional(),
  reward: z.number(),
  cost: z.number(),
  removed: z.enum(['Bene', 'Male', 'Neutrale']).nullable(),
});
/** What an item used up says (the parser's `loregame.used`). */
const usedSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  item: z.string(),
  found: z.array(listedSchema),
});

/** Whose a player's event is: the owner's, or a player's by name; none for one unnamed. */
function whoseOf(e: BusEvent): Whose | undefined {
  const player = e['player'];
  if (e['owner'] === true) return { owner: true };
  return typeof player === 'string' && player !== '' ? { owner: false, player } : undefined;
}

/** `qty` of `item` less in `whose`'s inventory, at `at`, if they hold it: exact while it was, so many held. */
function used(s: LoreState, whose: Whose, item: string, at: string, qty = 1): LoreState {
  const inv = inventoryOf(s, whose);
  const next = inv === undefined ? undefined : without(s.names, inv, item, qty, at);
  if (next === undefined || next === inv) return s;
  return withInventory(s, whose, { ...next, held: heldOf(next.items) }, at);
}

/**
 * A generator used (§5.13): one of its kind gone from its player's inventory, the coins it gave
 * and cost moved, a guardian made recorded at the place they are; a season made, every season
 * generator of its faction's players gone. An item `/usa` used up (the moving box): one gone. What
 * either gave reaches the inventory as a drop does (`reduce`).
 */
function reduceGenerators(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== GENERATED_EVENT && e.type !== USED_EVENT) return state;
  const whose = whoseOf(e);
  // One of a player not known: it is no one's inventory, but what it changes for all holds.
  if (whose === undefined)
    return withoutSeasonGenerators(
      state,
      generatedSchema.safeParse(e).data?.removed ?? null,
      asIso(e.t)
    );
  const at = asIso(e.t);
  const name = whose.owner ? ownerKey(state) : whose.player;
  let s = state;
  if (!whose.owner && playerOf(s, whose.player) === null)
    s = { ...s, players: withKey(s.players, whose.player, initialPlayer(at)) };
  if (e.type === USED_EVENT) {
    const u = usedSchema.safeParse(e);
    return u.success ? used(s, whose, u.data.item, at) : state;
  }
  const g = generatedSchema.safeParse(e);
  if (!g.success) return state;
  s = used(s, whose, GENERATORS[g.data.kind], at);
  const p = name === null ? null : playerOf(s, name);
  if (p !== null && name !== null) {
    const coins = g.data.reward - g.data.cost;
    const stats =
      coins === 0 ? p.stats : move(p.stats, 'coins', (v) => Number(v) + coins, true, at);
    s = { ...s, players: withKey(s.players, name, { ...p, as_of: at, stats }) };
    // A guardian is made where its player stands (§5.9): one made there now.
    const here = Object.hasOwn(p.stats, 'location')
      ? (p.stats['location']?.value as { code?: unknown } | null)
      : null;
    if (g.data.kind === 'guardian' && typeof here?.code === 'string')
      s = { ...s, guardians: withKey(s.guardians, here.code, true) };
  }
  return withoutSeasonGenerators(s, g.data.removed, at);
}

/** `s` with no season generator held by any player of `faction`'s, once a season was made of it. */
function withoutSeasonGenerators(s: LoreState, faction: string | null, at: string): LoreState {
  if (faction === null) return s;
  let next = s;
  for (const [player, q] of Object.entries(s.players)) {
    const theirs = Object.hasOwn(q.stats, 'alignment') ? q.stats['alignment']?.value : undefined;
    if (theirs !== faction) continue;
    const w: Whose = player === ownerKey(next) ? { owner: true } : { owner: false, player };
    const inv = inventoryOf(next, w);
    const h = inv === undefined ? undefined : own(inv.items, GENERATORS.season);
    if (inv === undefined || h === undefined || h.qty === 0) continue;
    const items = withItem(inv.items, GENERATORS.season, { ...h, qty: 0, date: at });
    next = withInventory(next, w, { ...inv, items, held: heldOf(items) }, at);
  }
  return next;
}

const countedSchema = listedSchema.extend({ qty: z.number() });
/** What a recipe list says (the parser's `loregame.recipes`). */
const recipeListSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  recipes: z.array(
    z.object({
      name: z.string(),
      level: z.number(),
      lacking: z.number().nullable(),
      starred: z.boolean(),
    })
  ),
});
/** What a recipe's needs say (the parser's `loregame.recipe`). */
const recipeNeedsSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  name: z.string(),
  lacking: z.array(countedSchema),
  held: z.array(countedSchema),
});
/** What a recipe made says (the parser's `loregame.recipeMade`). */
const recipeMadeSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  used: z.array(countedSchema),
  made: countedSchema,
});

/**
 * The recipe a recipe made was (it names none): the one known to take the same items, or to give
 * the same, as a craft showed it, else as its creation told; else the one whose creation recites
 * its `story` (`recipeByStory`). None if no one recipe is.
 */
export function recipeMadeOf(
  s: LoreState,
  used: readonly { item: string }[],
  made: { item: string },
  story: string | null = null
): string | undefined {
  // By the names the items have now: a recipe's may have been told by older ones.
  const links = nameLinksOf(s.names);
  const key = (items: readonly { item: string }[]) =>
    JSON.stringify(items.map((i) => nameNow(links, i.item)).sort());
  const takes = key(used);
  const created = recipesCreated(s.creations);
  const fits = [...new Set([...Object.keys(s.recipes), ...created.keys()])].filter((name) => {
    const r = ownOf(s.recipes, name);
    const takesThem = r !== undefined && r.ingredients.length > 0 && key(r.ingredients) === takes;
    const gives = (r?.made ?? created.get(name)?.gives)?.item;
    return (
      takesThem || (gives !== undefined && nameNow(links, gives) === nameNow(links, made.item))
    );
  });
  return fits.length === 1 ? (fits[0] as string) : recipeByStory(s, story);
}

/** A recipe's level, from its creation's code (`L2`); none for another code. */
const recipeLevelOf = (code: string | null | undefined): number | null => {
  const m = /^L(\d+)$/u.exec(code ?? '');
  return m === null ? null : Number(m[1]);
};

/**
 * The recipes with what a creation told of `name`, its level and ingredients (`at`, when): each
 * only where the state knows none, since a list, an answer and a craft tell the recipe as the game
 * has it now (it renames items), and are never undone by it. The same record if it adds nothing.
 */
function withRecipeCreated(
  recipes: LoreState['recipes'],
  name: string,
  told: { level: number | null; ingredients: readonly z.infer<typeof ingredient>[] },
  at: string
): LoreState['recipes'] {
  const was = ownOf(recipes, name);
  const ingredients = told.ingredients.map(({ item, rarity, tags }) => ({ item, rarity, tags }));
  if (was === undefined)
    return withKey(recipes, name, { level: told.level, ingredients, made: null, as_of: at });
  const next = {
    ...was,
    level: was.level ?? told.level,
    ingredients: was.ingredients.length > 0 ? was.ingredients : ingredients,
  };
  return next.level === was.level && next.ingredients.length === was.ingredients.length
    ? recipes
    : withKey(recipes, name, next);
}

/**
 * The recipes (§5.14). A creation tells its recipe's level and ingredients, until an answer or a
 * craft tells them anew; what it gives stays its creation's (`recipesOf`). A list sets the recipes the game has, by level, and the player's own, each
 * with how many items they lack (theirs is the whole list: those it does not name are gone). An
 * answer to `/ricetta <name>` tells what a recipe takes, and is evidence of its player's
 * inventory: each item held, exactly so many; each lacking, none (no item is both [M]). A recipe
 * made takes its items out (and its item in, as a drop, `reduce`), adds one to the player's
 * `recipes`, and, if it is known which recipe it was, tells what that takes and gives.
 */
function reduceRecipes(state: LoreState, e: BusEvent): LoreState {
  if (e.type === GENERATED_EVENT) {
    const g = generatedSchema.safeParse(e).data;
    if (g?.kind !== 'recipe' || g.name === null || !inSeason(state, asIso(e.t))) return state;
    const told = { level: recipeLevelOf(g.code), ingredients: g.used ?? [] };
    const recipes = withRecipeCreated(state.recipes, g.name, told, asIso(e.t));
    return recipes === state.recipes ? state : { ...state, recipes };
  }
  if (e.type !== RECIPES_EVENT && e.type !== RECIPE_EVENT && e.type !== RECIPE_MADE_EVENT)
    return state;
  const whose = whoseOf(e);
  if (whose === undefined) return state;
  const at = asIso(e.t);
  const name = whose.owner ? ownerKey(state) : whose.player;
  let s = state;
  if (!whose.owner && playerOf(s, whose.player) === null)
    s = { ...s, players: withKey(s.players, whose.player, initialPlayer(at)) };
  /** The player's recipes, changed by `f`, and maybe their stats. */
  const theirs = (
    f: (r: Player['recipes']) => Player['recipes'],
    stats: (st: Player['stats']) => Player['stats'] = (st) => st
  ): void => {
    const p = name === null ? null : playerOf(s, name);
    if (p === null || name === null) return;
    const next = { ...p, as_of: at, recipes: f(p.recipes), stats: stats(p.stats) };
    s = { ...s, players: withKey(s.players, name, next) };
  };
  if (e.type === RECIPES_EVENT) {
    const d = recipeListSchema.safeParse(e);
    if (!d.success) return state;
    for (const r of d.data.recipes) {
      const was = ownOf(s.recipes, r.name);
      s = {
        ...s,
        recipes: withKey(s.recipes, r.name, {
          level: r.level,
          ingredients: was?.ingredients ?? [],
          made: was?.made ?? null,
          as_of: at,
        }),
      };
    }
    theirs((before) =>
      d.data.recipes.reduce<Player['recipes']>((mine, r) => {
        const was = ownOf(before, r.name);
        // The items named lacking last, while they lack as many still.
        const items = was?.items != null && was.items.length === r.lacking ? was.items : null;
        return withKey(mine, r.name, {
          level: r.level,
          lacking: r.lacking,
          items,
          starred: r.starred,
          as_of: at,
        });
      }, {})
    );
    return s;
  }
  if (e.type === RECIPE_EVENT) {
    const d = recipeNeedsSchema.safeParse(e);
    if (!d.success) return state;
    const known = ownOf(s.recipes, d.data.name);
    // It takes one of each: a held item's count is the player's, the inventory's alone.
    const ingredients = [...d.data.lacking, ...d.data.held].map(({ item, rarity, tags }) => ({
      item,
      rarity,
      tags,
    }));
    s = {
      ...s,
      recipes: withKey(s.recipes, d.data.name, {
        level: known?.level ?? null,
        ingredients: ingredients.length > 0 ? ingredients : (known?.ingredients ?? []),
        made: known?.made ?? null,
        as_of: at,
      }),
    };
    theirs((r) => {
      const was = ownOf(r, d.data.name);
      return withKey(r, d.data.name, {
        level: was?.level ?? known?.level ?? null,
        lacking: d.data.lacking.length,
        items: d.data.lacking.map((l) => l.item),
        starred: was?.starred ?? false,
        as_of: at,
      });
    });
    const was = inventoryOf(s, whose);
    if (was === undefined) return s;
    let inv = was;
    let items = inv.items;
    // It says how many of each are held: of those lacking, none.
    for (const i of [...d.data.held, ...d.data.lacking]) inv = toldOf(s.names, inv, i.item, at);
    for (const h of d.data.held) {
      const before = own(items, h.item);
      items = withItem(items, h.item, {
        qty: h.qty,
        exact: true,
        date: at,
        via: before?.via ?? 'listing',
        rarity: h.rarity,
        tags: h.tags,
        ...(h.level === null
          ? before?.level === undefined
            ? {}
            : { level: before.level }
          : { level: h.level }),
      });
    }
    for (const l of d.data.lacking) {
      const before = own(items, l.item);
      if (before !== undefined && (before.qty !== 0 || !before.exact))
        items = withItem(items, l.item, { ...before, qty: 0, exact: true, date: at });
    }
    return items === was.items && inv === was
      ? s
      : withInventory(s, whose, { ...inv, items, held: heldOf(items) }, at);
  }
  const d = recipeMadeSchema.safeParse(e);
  if (!d.success) return state;
  for (const u of d.data.used) s = used(s, whose, u.item, at, u.qty);
  const story = e['story'];
  const which = recipeMadeOf(s, d.data.used, d.data.made, typeof story === 'string' ? story : null);
  // One known by its creation alone is the game's from this craft on.
  const recipe =
    which === undefined
      ? undefined
      : (ownOf(s.recipes, which) ?? ownOf(recipesOf(s, undefined), which));
  if (which !== undefined && recipe !== undefined) {
    const { item, rarity, tags } = d.data.made;
    s = {
      ...s,
      recipes: withKey(s.recipes, which, {
        level: recipe.level,
        ingredients: d.data.used.map(({ item, rarity, tags }) => ({ item, rarity, tags })),
        made: { item, rarity, tags },
        as_of: at,
      }),
    };
  }
  theirs(
    (r) => {
      if (which === undefined) return r;
      const was = ownOf(r, which);
      // Made: their list marks it `[*]` from now on (§5.14), until a list says otherwise. What
      // they lack now is not known: what it took may have been all they held.
      return withKey(r, which, {
        level: was?.level ?? recipe?.level ?? null,
        lacking: null,
        items: null,
        starred: true,
        as_of: at,
      });
    },
    (st) =>
      Object.hasOwn(st, 'recipes') ? move(st, 'recipes', (v) => Number(v) + 1, true, at) : st
  );
  return s;
}

/**
 * Where a recipe's description is recorded, and whether its copies agree: its creation's text
 * alone, its first craft's story alone, both word for word, or both told otherwise (`mismatch`:
 * the creation's is the description).
 */
export const DESCRIBED = ['creation', 'discovery', 'both', 'mismatch'] as const;
export type Described = (typeof DESCRIBED)[number];

/** A recipe as the state's readers see it: the game's facts, and its one description. */
export interface RecipeView extends Recipe {
  /** Its description: its creation's text, else its first craft's story; none if neither. */
  description: string | null;
  /** Where its description is recorded, and whether the copies agree; none without one. */
  described: Described | null;
  /**
   * The item its creation said it makes, as it was called then: the game's secret, as `made` is,
   * which alone is what a craft showed. None for one whose creation is not known.
   */
  gives: { item: string; rarity: string } | null;
}

/** What the season's creations tell of a recipe: when it was first made, and the earliest of each. */
interface RecipeCreated {
  at: string;
  /** Its level's code (`L2`), what it gives' rarity too. */
  code: string | null;
  /** The earliest that tells a description. */
  told?: Creation;
  gives: { item: string; rarity: string } | null;
}

/** A text, none if blank. */
const toldText = (t: string | null | undefined): string | null =>
  t == null || t.trim() === '' ? null : t;

/**
 * Each recipe created this season, by its exact name: when it was first, and the earliest creation
 * of it that tells a description, and what it gives (an amendment's may tell none).
 */
function recipesCreated(creations: Creations): Map<string, RecipeCreated> {
  const by = new Map<string, RecipeCreated>();
  for (const [, c] of ordered(creations)) {
    if (c.kind !== 'recipe' || c.name === null) continue;
    const was = by.get(c.name);
    const told = was?.told ?? (toldText(c.text) === null ? undefined : c);
    by.set(c.name, {
      at: was?.at ?? c.at,
      code: was?.code ?? c.code,
      gives: was?.gives ?? (c.gives == null ? null : { item: c.gives, rarity: c.code ?? '' }),
      ...(told === undefined ? {} : { told }),
    });
  }
  return by;
}

/**
 * A recipe's description, from the two places the game recites it: its creation's text (the
 * `/generaricetta` preview), else the story its first craft recited (its discovery). The two are
 * one text, compared as `recipeByStory` matches a craft to a creation, trimmed.
 */
function describedOf(
  s: LoreState,
  name: string,
  created: Creation | undefined
): Pick<RecipeView, 'description' | 'described'> {
  const text = toldText(created?.text);
  const found = ownOf(s.discoveries.recipes, name);
  const story = found?.recipe === name ? toldText(found.story) : null;
  if (text === null) return { description: story, described: story === null ? null : 'discovery' };
  if (story === null) return { description: text, described: 'creation' };
  return { description: text, described: text.trim() === story.trim() ? 'both' : 'mismatch' };
}

/**
 * Every recipe the state knows, by name, each with its description and what its creation said it
 * gives: the game's (`recipes`, as its creation, lists and answers last told), then, the earliest
 * first, those known by their creation alone (no ingredients nor `made` told yet, `as_of` its
 * creation's time). A craft's recipe is one of these (`recipeMadeOf`). Worked out once per state (`keptByState`).
 */
export const recipesOf = keptByState((s: LoreState, _: undefined): Record<string, RecipeView> => {
  const created = recipesCreated(s.creations);
  const out: Record<string, RecipeView> = {};
  const put = (name: string, r: Recipe): void => {
    const c = created.get(name);
    const value = { ...r, gives: c?.gives ?? null, ...describedOf(s, name, c?.told) };
    Object.defineProperty(out, name, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  };
  for (const [name, r] of Object.entries(s.recipes)) put(name, r);
  const alone = [...created].filter(([name]) => !Object.hasOwn(s.recipes, name));
  alone.sort(([a, x], [b, y]) => (x.at === y.at ? (a < b ? -1 : 1) : x.at < y.at ? -1 : 1));
  for (const [name, c] of alone)
    put(name, { level: recipeLevelOf(c.code), ingredients: [], made: null, as_of: c.at });
  return out;
});

/**
 * A recipe, by its name or a part of it (as `/ricetta <name>`, ignoring case, when one recipe
 * alone has it), with its description and a player's own (the owner's unless named); none if no
 * one recipe the state knows (`recipesOf`) is named so.
 */
export function recipeOf(
  s: LoreState,
  name: string,
  player?: string
): (RecipeView & { name: string; player: Player['recipes'][string] | null }) | null {
  const all = recipesOf(s, undefined);
  const part = name.toLowerCase();
  const named = Object.keys(all).filter((k) => k.toLowerCase().includes(part));
  const key = ownOf(all, name) === undefined ? (named.length === 1 ? named[0] : undefined) : name;
  const recipe = key === undefined ? undefined : ownOf(all, key);
  if (key === undefined || recipe === undefined) return null;
  const who = keyOfQuery(s, player);
  const p = who === null ? null : playerOf(s, who);
  return { name: key, ...recipe, player: p === null ? null : (ownOf(p.recipes, key) ?? null) };
}

/** What a purchase event says (the parser's `loregame.purchase`). */
const purchaseSchema = z.looseObject({
  player: z.string(),
  owner: z.boolean(),
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  price: z.number(),
  qty: z.number(),
});

/**
 * A purchase at the shop (§5.12), as its listing's edits tell it: its price off the buyer's `coins`
 * (exact if they were). The item reaches their inventory as a drop does (`reduce`, `via:
 * 'purchase'`), and their listing, edited back, marks it bought for the day.
 */
function reducePurchase(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== PURCHASE_EVENT) return state;
  const b = purchaseSchema.safeParse(e);
  if (!b.success || (!b.data.owner && b.data.player === '')) return state;
  const key = b.data.owner ? ownerKey(state) : (keyIn(state, b.data.player) ?? b.data.player);
  if (key === null) return state;
  const at = asIso(e.t);
  const p = playerOf(state, key) ?? initialPlayer(at);
  const stats = move(p.stats, 'coins', (v) => Number(v) - b.data.price * b.data.qty, true, at);
  return { ...state, players: withKey(state.players, key, { ...p, as_of: at, stats }) };
}

function reduceShop(state: LoreState, e: BusEvent): LoreState {
  if (e.type !== SHOP_EVENT) return state;
  const parsed = shopListingSchema.safeParse(e);
  if (!parsed.success) return state;
  const listing = parsed.data;
  const day = shopDayOf(e.t);
  const was = state.shop;
  if (was.day !== null && day < was.day) return state;
  const at = asIso(e.t);
  const items = listing.items.map(({ item, rarity, tags, price }) => ({
    item,
    rarity,
    tags,
    price,
  }));
  const newDay = was.day !== day;
  let seen = was.seen;
  for (const i of items) {
    const before = ownOf(seen, i.item);
    if (before !== undefined && before.last === day && before.rarity === i.rarity) continue;
    seen = withKey(seen, i.item, {
      rarity: i.rarity,
      tags: i.tags,
      first: before?.first ?? day,
      last: day,
      days: (before?.days ?? 0) + (before?.last === day ? 0 : 1),
    });
  }
  const bought = withKey(
    newDay ? {} : was.bought,
    listing.player,
    listing.items.filter((i) => i.bought).map((i) => i.item)
  );
  return {
    ...state,
    shop: {
      day,
      sagra: listing.sagra,
      items: !newDay && sameItems(was.items, items) ? was.items : items,
      as_of: at,
      bought,
      seen,
    },
  };
}

/** The shop now, as `state.shop` answers it. */
export interface ShopNow {
  day: string | null;
  sagra: string | null;
  as_of: string | null;
  /** Its day is today's, in Italy: what it lists is on sale now. */
  today: boolean;
  /** Each item, `bought` by the player asked about (none: not known). */
  items: (z.infer<typeof shopItemSchema> & { bought: boolean | null })[];
}

/**
 * The shop now (§5.12): its day's items, each marked bought or not by `player` (the owner unless
 * named; none when their listing of the day was not read), and whether its day is today's at `now`.
 */
export function shopOf(s: LoreState, now: number, player?: string): ShopNow {
  const who = keyOfQuery(s, player) ?? '';
  const mine = ownOf(s.shop.bought, who);
  return {
    day: s.shop.day,
    sagra: s.shop.sagra,
    as_of: s.shop.as_of,
    today: s.shop.day !== null && s.shop.day === shopDayOf(now),
    items: s.shop.items.map((i) => ({
      ...i,
      bought: mine === undefined ? null : mine.includes(i.item),
    })),
  };
}

/**
 * What a change of the state tells, as `loregame-state` announces it: read with the links between
 * item names applied (§6.10), so that a new name of an item known is news of nothing; and an answer
 * on two names is news of that answer alone.
 */
export function announce(was: LoreState, now: LoreState, e: BusEvent): Announcement[] {
  const names = announceNames(was, now, e);
  if (e.type === NAMES_EVENT) return names;
  const looks = announceLooks(was, now, e);
  if (e.type === MISSING_EVENT) return looks;
  const before = linked(was);
  const after = linked(now);
  const owner = (key: string): boolean => key === ownerKey(after);
  /** Who a ban's key is, by reference (game-bots 0.67.0); none for the owner not known. */
  const who = (key: string) => ({ player: key === '' ? null : refOfKey(key) });
  // A ban moved from a player's username to their id (`relink`) is the same ban.
  const links = linksOf(before, after, e);
  const moved = (key: string): string | undefined => {
    const username = links.find(([id]) => id === key)?.[1].toLowerCase();
    if (username === undefined) return undefined;
    return Object.keys(before.bans).find((k) => !isId(k) && k.toLowerCase() === username);
  };
  const same = (key: string, b: Ban): boolean => {
    const was = Object.hasOwn(before.bans, key) ? key : moved(key);
    return was !== undefined && before.bans[was]?.until === b.until;
  };
  const set = Object.entries(after.bans).flatMap(([player, b]) =>
    same(player, b)
      ? []
      : [
          {
            type: 'banned',
            payload: { ...who(player), until: b.until, owner: owner(player) },
          },
        ]
  );
  const relinked = new Set(Object.keys(after.bans).map(moved));
  const ended = Object.keys(before.bans).flatMap((player) =>
    Object.hasOwn(after.bans, player) || relinked.has(player)
      ? []
      : [
          {
            type: 'unbanned',
            payload: {
              ...who(player),
              owner: player === ownerKey(before),
              reason: e.type === UNBAN_EVENT ? 'lifted' : 'expired',
            },
          },
        ]
  );
  return [
    ...set,
    ...ended,
    ...announceAccumulo(before.accumulo, after.accumulo, e),
    ...announceStats(before, after, e),
    ...announceMarket(before, after, e),
    ...announceShop(before, after, e),
    ...announceCatalogued(before, after),
    ...announceCreations(before, after, e),
    ...announceDiscoveries(before, after),
    ...names,
    ...looks,
  ];
}

/** What a pair not answered itself is by the owner's other answers, while they stand (§6.10). */
type Settled = Pick<ItemPair, 'status' | 'by' | 'at'> & Required<Pick<ItemPairView, 'settled'>>;
function settledBy(s: LoreState, p: ItemPair): Settled | undefined {
  if (p.status !== 'open' || p.joined !== null) return undefined;
  const links = nameLinksOf(s.names);
  const old = nameNow(links, p.old);
  if (old === nameNow(links, p.new)) {
    const times = s.names.pairs.flatMap((q) =>
      q.status === 'same' && nameNow(links, q.old) === old ? [q.at] : []
    );
    const at = times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a), p.at);
    return { status: 'same', by: 'owner', at, settled: 'links' };
  }
  const m = ownOf(s.looks?.missing ?? {}, old);
  return m === undefined || m.status === 'open'
    ? undefined
    : { status: 'different', by: 'owner', at: m.at, settled: 'missing' };
}
/** Whether the owner is still to say of the pair `p`. */
const isAsked = (s: LoreState, p: ItemPair): boolean =>
  p.status === 'open' && p.joined === null && settledBy(s, p) === undefined;

/** Whether the ingredient menu lists the name `name`, alone, of a pair of `rarity` (§6.11). */
function listedNow(s: LoreState, name: string, rarity: string): Presence {
  // Under the links, the catalogue gives an old name's entry as its current one's.
  const entry = ownOf(s.catalogue, name) ?? ownOf(s.catalogue, nameNow(nameLinksOf(s.names), name));
  return presenceOf(s.looks, { ...askedOf(s, [name], entry), rarity });
}

/**
 * A pair of item names as its reader sees it: with when each was first and last seen, whether the
 * menu lists each, and what the data says of one still open.
 */
function pairView(s: LoreState, p: ItemPair): ItemPairView {
  const { since, look, ...pair } = p;
  // A name kept from before the state recorded when it was last named: when the game first did.
  const last = (name: string): string | null =>
    ownOf(s.last_seen, name) ?? ownOf(s.catalogue, name)?.seen ?? null;
  const settled = settledBy(s, p);
  const menu =
    p.joined === null
      ? { old: listedNow(s, p.old, p.rarity), new: listedNow(s, p.new, p.rarity) }
      : undefined;
  const says =
    menu === undefined || p.status !== 'open' || settled !== undefined
      ? undefined
      : saysOf(p, {
          menu,
          last: { old: last(p.old) },
          // Under the links, an item's creation is its older name's: no creation of this one.
          made: namesHad(s, p.new).length === 1 && madeOf(s, p.new).length > 0,
          refused: answerRefused(s.names, { old: p.old, new: p.new, answer: 'same' }) !== undefined,
        });
  return {
    ...pair,
    ...settled,
    ...(menu === undefined ? {} : { menu }),
    ...(says === undefined ? {} : { says }),
    // No look speaks of a special rarity: a state kept by game-bots 0.87.4 may hold one that did.
    ...(look === undefined || isSpecialRarity(p.rarity) ? {} : { look }),
    seen: {
      old: { first: since.old, last: last(p.old) },
      new: { first: since.new, last: last(p.new) },
    },
  };
}

/** What `itemNamesOf` filters by: each optional. */
export interface ItemNamesFilter {
  status?: ItemPair['status'] | undefined;
  name?: string | undefined;
}

/** The pairs of item names that look alike (§6.10), in the order raised: of a status, of a name. */
export function itemNamesOf(s: LoreState, filter: ItemNamesFilter = {}): ItemPairView[] {
  return s.names.pairs
    .filter(
      (p) =>
        (filter.status === undefined || (settledBy(s, p)?.status ?? p.status) === filter.status) &&
        (filter.name === undefined || p.old === filter.name || p.new === filter.name)
    )
    .map((p) => pairView(s, p));
}

/**
 * Why the owner's answer `a` on two item names is not taken (§6.10); none if it is: a name the
 * catalogue does not list, the older given as the newer, or what `answerRefused` tells.
 */
export function namesRefused(s: LoreState, a: NamesAnswered): string | undefined {
  const refused = answerRefused(s.names, a);
  if (refused !== undefined) return refused;
  const unknown = [a.old, a.new].find((name) => !Object.hasOwn(s.catalogue, name));
  if (unknown !== undefined) return `“${unknown}” is no catalogued item’s name`;
  const pair = pairOf(s.names, a.old, a.new);
  if (pair === undefined && a.answer === 'same') {
    // Never raised, so never told of a new item made under the older name: asked now.
    const raised = withAnswer(initialItemNames(), { ...a, answer: 'open' }, '', {
      rarity: '',
      first: (name) => ownOf(s.catalogue, name)?.first ?? '',
    });
    const why = answerRefused(
      withMade(raised, (item) => madeOf(s, item), ''),
      a
    );
    if (why !== undefined) return why;
  }
  const first = (name: string): number => Date.parse(ownOf(s.catalogue, name)?.first ?? '');
  const reversed = pair === undefined ? first(a.old) > first(a.new) : pair.old !== a.old;
  return reversed ? `“${a.new}” is the older name: it was first seen before “${a.old}”` : undefined;
}

/**
 * What a creation forwarded to another bot, of `item` made at `at` (ISO), would tell the state: the
 * item (`item`: the catalogue does not list it, or its name was an older item's, §6.10), when it was
 * made alone (`made`), or nothing (`known`).
 */
export function forwardedTells(s: LoreState, item: string, at: string): 'item' | 'made' | 'known' {
  if (!Object.hasOwn(s.catalogue, item) || brokenBy(s.names, item, at) !== undefined) return 'item';
  return isMadeKnown(s, item, at) ? 'known' : 'made';
}

/** The pairs of item names raised, told apart by the game's words, or answered by the owner. */
function announceNames(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  if (before.names.pairs === after.names.pairs) return [];
  return after.names.pairs.flatMap((p): Announcement[] => {
    if (before.names.pairs.includes(p) || p.joined !== null) return [];
    const was = before.names.pairs.find(
      (q) => q.joined === null && q.old === p.old && q.new === p.new
    );
    if (e.type === NAMES_EVENT)
      return [
        {
          type: 'itemNamesAnswered',
          payload: { ...pairView(after, p), before: was?.status ?? null },
        },
      ];
    if (was?.status === p.status) return [];
    if (p.status === 'open')
      return isAsked(after, p) ? [{ type: 'itemNamesRaised', payload: pairView(after, p) }] : [];
    return p.by === 'evidence' ? [{ type: 'itemNamesSettled', payload: pairView(after, p) }] : [];
  });
}

/** An item missing as its reader sees it, with what it may be called now. */
function missingView(s: LoreState, m: Missing): MissingItem {
  const names = foundBy(s, m.item);
  const from = lastNamed(s, names);
  const named = names.flatMap((n) => ownOf(s.last_seen, n) ?? ownOf(s.catalogue, n)?.seen ?? []);
  const firsts = names.flatMap((n) => ownOf(s.catalogue, n)?.first ?? []);
  const candidates = Object.entries(linked(s).catalogue)
    .filter(
      ([item, c]) =>
        item !== m.item &&
        c.rarity === m.rarity &&
        Date.parse(c.first) > from &&
        !isEquipment(s, namesHad(s, item))
    )
    .map(([item, c]) => ({
      item,
      first: c.first,
      likeness: likeness(m.item, item),
      made: madeOf(s, item).length > 0,
    }))
    .sort((a, b) => b.likeness - a.likeness || Date.parse(a.first) - Date.parse(b.first))
    .slice(0, CANDIDATES);
  const earliest = (a: string, b: string): string => (Date.parse(b) < Date.parse(a) ? b : a);
  const latest = (a: string, b: string): string => (Date.parse(b) > Date.parse(a) ? b : a);
  return {
    ...m,
    seen: {
      first: firsts.length === 0 ? m.first.sent : firsts.reduce(earliest),
      last: named.length === 0 ? null : named.reduce(latest),
    },
    candidates,
  };
}

/** The items missing the owner may be told of: none of a name linked to another since, nor unasked. */
const missingIn = (s: LoreState): Missing[] =>
  Object.values(s.looks?.missing ?? {}).filter(
    (m) => !nameLinksOf(s.names).now.has(m.item) && !isUnasked(m)
  );

/** What `missingItemsOf` filters by: each optional. */
export interface MissingFilter {
  status?: Missing['status'] | undefined;
  item?: string | undefined;
}

/**
 * The items the latest complete look at their rarity did not list (§6.11), in the order raised: of a
 * status, of a name; without either, those the owner did not say exist.
 */
export function missingItemsOf(s: LoreState, filter: MissingFilter = {}): MissingItem[] {
  const { status, item } = filter;
  return missingIn(s)
    .filter(
      (m) =>
        (item === undefined || m.item === item) &&
        (status === undefined ? item !== undefined || m.status !== 'exists' : m.status === status)
    )
    .sort((a, b) => Date.parse(a.raised) - Date.parse(b.raised))
    .map((m) => missingView(s, m));
}

/** The names cut short that no catalogued item explains now. */
const unknownIn = (s: LoreState): UnknownLabel[] => {
  const names = Object.keys(s.catalogue);
  return (s.looks?.unknown ?? []).filter((u) => !isExplained(u, names));
};

/** The latest complete look at each rarity, and the names cut short not known. */
export const menuLooksOf = (s: LoreState): MenuLooks => ({
  coverage: Object.entries(s.looks?.coverage ?? {})
    // A state kept by game-bots 0.87.4 may hold one.
    .filter(([rarity]) => !isSpecialRarity(rarity))
    .map(([rarity, { look, listed }]) => ({ rarity, look, listed }))
    .sort((a, b) => Date.parse(b.look.sent) - Date.parse(a.look.sent)),
  unknown: unknownIn(s),
});

/** The catalogue as its reader sees it: an item the owner said is removed says when. */
export function catalogueNow(
  s: LoreState
): Record<string, LoreState['catalogue'][string] & { removed?: string }> {
  let all: ReturnType<typeof catalogueNow> = s.catalogue;
  for (const m of missingIn(s)) {
    const entry = m.status === 'removed' ? ownOf(s.catalogue, m.item) : undefined;
    if (entry !== undefined) all = withKey(all, m.item, { ...entry, removed: m.at });
  }
  return all;
}

/**
 * What the owner's `answers` on items missing come to (§6.11): the facts to keep of those taken, each
 * with the looks that missed its item, the last one where an item is answered twice; the items that
 * have their answer already; and why each other is refused.
 */
export function missingAnswersOf(
  s: LoreState,
  answers: readonly MissingAnswered[]
): { facts: MissingFact[]; same: string[]; refused: { item: string; error: string }[] } {
  const facts: MissingFact[] = [];
  const same: string[] = [];
  const refused: { item: string; error: string }[] = [];
  for (const a of new Map(answers.map((x) => [x.item, x])).values()) {
    const error = missingRefused(s, a);
    const m = ownOf(s.looks?.missing ?? {}, a.item);
    if (error !== undefined) refused.push({ item: a.item, error });
    else if (m === undefined || m.status === a.answer) same.push(a.item);
    else facts.push({ ...a, rarity: m.rarity, first: m.first, last: m.last });
  }
  return { facts, same, refused };
}

/** Why the owner's answer `a` on an item missing is not taken (§6.11); none if it is. */
export function missingRefused(s: LoreState, { item }: MissingAnswered): string | undefined {
  if (!Object.hasOwn(s.catalogue, item)) return `“${item}” is no catalogued item’s name`;
  const now = nameNow(nameLinksOf(s.names), item);
  if (now !== item) return `“${item}” is “${now}” now, by your answer: it is not missing`;
  return !missingIn(s).some((m) => m.item === item)
    ? `no complete look at the ingredient menu misses “${item}”`
    : undefined;
}

/**
 * What the latest complete look found, for the owner's notice: every item still open that it missed,
 * every name cut short it listed, every pair it noted, new or not; none before any look.
 */
export function latestFound(s: LoreState): LookFound | null {
  const look = s.looks?.latest ?? null;
  if (look === null) return null;
  const its = (l: typeof look | undefined): boolean => l !== undefined && sameLook(l, look);
  return {
    look,
    items: missingItemsOf(s, { status: 'open' }).filter((m) => its(m.last)),
    unknown: unknownIn(s).filter((u) => its(u.look)),
    pairs: s.names.pairs.filter((p) => isAsked(s, p) && its(p.look)).map((p) => pairView(s, p)),
  };
}

/** What a complete look found new, an item missing answered, and each found again. */
function announceLooks(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  if (before.looks === after.looks) return [];
  const was = before.looks?.missing ?? {};
  const all = missingIn(after);
  if (e.type === MISSING_EVENT) {
    const items = all
      .filter((m) => m !== ownOf(was, m.item))
      .map((m) => ({ ...missingView(after, m), before: ownOf(was, m.item)?.status ?? null }));
    // Several answered at once are one piece of news.
    return Array.isArray(e['answers'])
      ? [{ type: 'missingItemsAnswered', payload: { items } }]
      : items.map((payload) => ({ type: 'missingItemAnswered', payload }));
  }
  const said = saidIn(after, keyed(after, e)[1]);
  const found = missingIn(before)
    .filter((m) => !Object.hasOwn(after.looks?.missing ?? {}, m.item))
    .map((m): Announcement => {
      const how = foundAs(m, foundBy(after, m.item), said) ?? 'label';
      return { type: 'missingItemFound', payload: { ...missingView(after, m), found: how } };
    });
  const latest = latestFound(after);
  const last = before.looks?.latest;
  if (latest === null || (last != null && sameLook(latest.look, last))) return found;
  const fresh: LookFound = {
    look: latest.look,
    items: latest.items.filter((m) => ownOf(was, m.item)?.status !== 'open'),
    unknown: latest.unknown.filter(
      (u) => before.looks?.unknown.some((x) => x.label === u.label) !== true
    ),
    pairs: latest.pairs.filter(
      (p) => before.names.pairs.find((q) => q.old === p.old && q.new === p.new)?.look === undefined
    ),
  };
  return fresh.items.length + fresh.unknown.length + fresh.pairs.length === 0
    ? found
    : [...found, { type: 'menuLookFound', payload: { ...fresh } }];
}

/** The older names an item of the current name `name` may be known by, by the pairs open. */
function mayBe(s: LoreState, name: string): string[] {
  const links = nameLinksOf(s.names);
  const older = s.names.pairs.flatMap((p) =>
    isAsked(s, p) && nameNow(links, p.new) === name ? [nameNow(links, p.old)] : []
  );
  return [...new Set(older)].filter((n) => n !== name);
}

/**
 * The links between an id and a username an event made (`relink`): a rename's, a username
 * identified, the owner's username replaced by their id.
 */
function linksOf(before: LoreState, after: LoreState, e: BusEvent): [string, string][] {
  const links: [string, string][] = [];
  const pair = (id: unknown, username: unknown): void => {
    if (typeof id === 'string' && typeof username === 'string') links.push([id, username]);
  };
  if (e.type === RENAMED_EVENT) pair(e['playerId'], e['previousName']);
  if (e.type === IDENTIFIED_EVENT) pair(e['id'], e['username']);
  pair(after.owner.player?.id, before.owner.player?.username);
  return links;
}

/** The discoveries this season, the earliest first: of a kind, since a time, by a discoverer. */
export function discoveriesView(s: LoreState, filter: DiscoveriesFilter = {}): DiscoveryView[] {
  const player = filter.player === undefined ? undefined : (keyOfQuery(s, filter.player) ?? '');
  return discoveriesOf(s.discoveries, { ...filter, player });
}

/** One discovery: an item's by its exact name, a recipe's by its name (else its item's); none if none. */
export function discoveryOf(
  s: LoreState,
  ref: { kind: 'item' | 'recipe'; name: string }
): DiscoveryView | null {
  return discoveriesView(s, { kind: ref.kind }).find((d) => d.name === ref.name) ?? null;
}

/**
 * Each discovery new (`discovery`), from live news alone: an item's first ownership in a group,
 * after one in a private chat, is no new discovery. One of a name that may be another item's,
 * renamed, says which (`maybe`).
 */
function announceDiscoveries(before: LoreState, after: LoreState): Announcement[] {
  if (before.discoveries === after.discoveries) return [];
  const fresh = (kind: 'item' | 'recipe'): string[] => {
    const was = kind === 'item' ? before.discoveries.items : before.discoveries.recipes;
    const now = kind === 'item' ? after.discoveries.items : after.discoveries.recipes;
    return Object.keys(now).filter((k) => !Object.hasOwn(was, k));
  };
  const views = discoveriesView(after);
  return (['item', 'recipe'] as const).flatMap((kind) =>
    fresh(kind).flatMap((name) => {
      const v = views.find((d) => d.kind === kind && d.name === name);
      if (v === undefined) return [];
      const maybe = kind === 'item' ? mayBe(after, name) : [];
      return [{ type: 'discovery', payload: { ...v, ...(maybe.length === 0 ? {} : { maybe }) } }];
    })
  );
}

/**
 * A creation as a consumer reads it (#20): its id, its author by reference (src/player-ref.ts:
 * showing their username is the caller's).
 */
export interface CreationView extends Creation {
  id: string;
}

/** `c` as a consumer reads it, with its id. */
export function creationView(_: LoreState, id: string, c: Creation): CreationView {
  return { id, ...c };
}

/** What `creationsOf` filters by: each optional. */
export interface CreationsFilter {
  player?: string | undefined;
  kind?: string | undefined;
  name?: string | undefined;
  text?: string | undefined;
  since?: string | undefined;
}

/**
 * The creations this season (#20), the earliest first: by a player (their username in any case,
 * or id), of a kind, by exact name or story text, made at or after a time.
 */
export function creationsOf(s: LoreState, filter: CreationsFilter = {}): CreationView[] {
  const who = filter.player === undefined ? undefined : (keyOfQuery(s, filter.player) ?? '');
  const from = filter.since === undefined ? undefined : Date.parse(filter.since);
  // An item's name may be one it had (§6.10); anything else's is its own.
  const now = filter.name === undefined ? undefined : nameNow(nameLinksOf(s.names), filter.name);
  return ordered(s.creations)
    .map(([id, c]) => creationView(s, id, c))
    .filter(
      (c) =>
        (who === undefined || c.author.player?.id === who || isUsername(c.author.player, who)) &&
        (filter.kind === undefined || c.kind === filter.kind) &&
        (filter.name === undefined || c.name === (ITEM_KINDS.has(c.kind) ? now : filter.name)) &&
        (filter.text === undefined || c.text === filter.text) &&
        (from === undefined || Date.parse(c.at) >= from)
    );
}

/**
 * Every item made usable with a picture from the game (#33, src/item-pictures.ts), in name order:
 * its latest use's, its creation's, and every one kept; one by its exact name.
 */
export function itemPicturesView(
  s: LoreState,
  filter: { item?: string | undefined } = {}
): ItemPicturesView[] {
  return itemPicturesOf(s.item_pictures, filter);
}

/** What `bestiaryOf` filters by: each optional. */
export interface BestiaryFilter {
  name?: string | undefined;
  author?: string | undefined;
}

/**
 * Every guardian known this season (#31, src/bestiary.ts), the earliest first: its name, level,
 * author (its creation's) and pictures; one by its exact name, or those an author made (their
 * username in any case, or id).
 */
export function bestiaryOf(s: LoreState, filter: BestiaryFilter = {}): GuardianView[] {
  const made = creationsOf(s, { kind: 'guardian' });
  const authored =
    filter.author === undefined
      ? undefined
      : creationsOf(s, { kind: 'guardian', player: filter.author });
  return guardiansOf(s.bestiary, made, { name: filter.name, authored });
}

/** One creation: by its id, or the season's earliest of a kind by its exact name or text. */
export function creationOf(
  s: LoreState,
  ref: { id?: string | undefined; kind?: string | undefined; name?: string; text?: string }
): CreationView | null {
  if (ref.id !== undefined) {
    const c = Object.hasOwn(s.creations, ref.id) ? s.creations[ref.id] : undefined;
    return c === undefined ? null : creationView(s, ref.id, c);
  }
  if (ref.kind === undefined || (ref.name === undefined && ref.text === undefined)) return null;
  return creationsOf(s, { kind: ref.kind, name: ref.name, text: ref.text })[0] ?? null;
}

/** A creation new from live news (`created`), and an author amended (`creationAmended`). */
function announceCreations(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  if (before.creations === after.creations) return [];
  if (e.type === AMEND_EVENT) {
    const changed = Object.entries(after.creations).find(([id, c]) => {
      const was = Object.hasOwn(before.creations, id) ? before.creations[id] : undefined;
      return was === undefined || was.history.length !== c.history.length;
    });
    if (changed === undefined) return [];
    const [id, c] = changed;
    const last = c.history.at(-1);
    return [
      {
        type: 'creationAmended',
        payload: {
          ...creationView(after, id, c),
          before: last === undefined ? null : last.before.player,
          reason: last?.reason ?? (e['reason'] as string),
        },
      },
    ];
  }
  if (e.type !== GENERATED_EVENT) return [];
  return Object.entries(after.creations)
    .filter(([id]) => !Object.hasOwn(before.creations, id))
    .map(([id, c]) => ({ type: 'created', payload: { ...creationView(after, id, c) } }));
}

/** The items new to the catalogue: their name, rarity and tags, how, and when the game saw them. */
function announceCatalogued(before: LoreState, after: LoreState): Announcement[] {
  if (before.catalogue === after.catalogue) return [];
  const found = Object.entries(after.catalogue)
    .filter(([item]) => !Object.hasOwn(before.catalogue, item))
    .map(([item, c]) => ({ item, rarity: c.rarity, tags: c.tags, via: c.via, seen: c.seen }));
  return found.length === 0 ? [] : [{ type: 'itemsCatalogued', payload: { items: found } }];
}

/**
 * The shop's items changed (a new day, or the same day's list told otherwise): its day, its sagra,
 * its items, and those never seen on sale before (`new`).
 */
function announceShop(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  if (e.type !== SHOP_EVENT) return [];
  if (sameItems(before.shop.items, after.shop.items) && before.shop.day === after.shop.day)
    return [];
  return [
    {
      type: 'shopChanged',
      payload: {
        day: after.shop.day,
        sagra: after.shop.sagra,
        items: after.shop.items,
        new: after.shop.items
          .filter((i) => !Object.hasOwn(before.shop.seen, i.item))
          .map((i) => i.item),
      },
    },
  ];
}

/**
 * An update of the market (the bot's own, or one out of turn) that changed it: the values it
 * quoted, and how it came. A market listed to a player is not an update.
 */
function announceMarket(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  if (e.type !== MARKET_EVENT || e['via'] === 'listing' || before.market === after.market)
    return [];
  const at = asIso(e.t);
  const companies = Object.entries(after.market.companies).filter(([, c]) => c.quote?.as_of === at);
  if (companies.length === 0) return [];
  return [
    {
      type: 'marketUpdated',
      payload: {
        via: companies[0]?.[1].quote?.via ?? e['via'],
        quotes: companies.map(([id, c]) => ({ id, company: c.name, ...(c.quote as object) })),
        gone: Object.entries(after.market_history.gone)
          .filter(([id, c]) => c.gone === at && !Object.hasOwn(before.market_history.gone, id))
          .map(([id, c]) => ({ id, company: c.name })),
      },
    },
  ];
}

/** Each stat a snapshot (a profile, the skills menu, the slots listed) said otherwise of. */
function announceStats(before: LoreState, after: LoreState, e: BusEvent): Announcement[] {
  // The player's key in the state (`keyed`): the owner's, theirs.
  const ref = refIn(e, 'player');
  const name =
    e['owner'] === true ? ownerKey(after) : ref === null ? undefined : keyFor(after, ref);
  const snapshot =
    e.type === PROFILE_EVENT ||
    e.type === SKILLS_EVENT ||
    e.type === EQUIPMENT_EVENT ||
    e.type === INVENTORY_EVENT;
  if (!snapshot || typeof name !== 'string' || name === '') return [];
  // A profile's mismatches carry its time; one already told (a profile at the same second) is not
  // told again.
  const at = asIso(e.t);
  const told = new Set(
    (playerOf(before, name)?.stats_drift ?? []).filter((d) => d.at === at).map((d) => d.stat)
  );
  const fresh = (playerOf(after, name)?.stats_drift ?? []).filter(
    (d) => d.at === at && !told.has(d.stat)
  );
  return fresh.map((d) => ({
    type: 'statsDrift',
    payload: {
      player: refOfKey(name),
      owner: e['owner'] === true,
      stat: d.stat,
      expected: d.expected,
      said: d.said,
    },
  }));
}

/** What a change of the accumulo tells: it is full, it was used, and each new disagreement. */
function announceAccumulo(before: Accumulo, after: Accumulo, e: BusEvent): Announcement[] {
  const told: Announcement[] = [];
  if (!before.ready && after.ready)
    told.push({
      type: 'accumuloReady',
      payload: {
        count: after.count,
        max: after.max,
        via: e.type === ACCUMULO_EVENT ? 'reading' : 'turn',
      },
    });
  if (after.used_at !== null && after.used_at !== before.used_at)
    told.push({
      type: 'accumuloUsed',
      payload: { turns: before.count, exact: before.exact },
    });
  const seen = new Set(before.drift.map((d) => `${d.kind}@${d.at}`));
  for (const d of after.drift)
    if (!seen.has(`${d.kind}@${d.at}`))
      told.push({
        type: 'accumuloDrift',
        payload: { kind: d.kind, counted: d.counted, said: d.said, max: d.max },
      });
  return told;
}

/** A player as the state keeps them, by username; none if never heard of. */
export const playerOf = (s: LoreState, name: string): Player | null => {
  const key = keyIn(s, name);
  return key === undefined ? null : (s.players[key] as Player);
};

/**
 * A player's last profile (the owner's unless named), whole, or one stat of it by its dotted path
 * (`level`, `coins`, `skills.Stoccaggio`, `equipment.weapon.level`): null if the state holds no
 * profile of theirs, or the profile has no such stat. Read as own properties only (players name
 * skills and items: `__proto__` is a name like any other).
 */
export function profileOf(s: LoreState, player?: string, stat?: string): unknown {
  const name = keyOfQuery(s, player);
  const profile = name === null ? null : (playerOf(s, name)?.profile ?? null);
  if (profile === null || stat === undefined || stat === '') return profile;
  let at: unknown = profile;
  for (const key of stat.split('.')) {
    if (typeof at !== 'object' || at === null || !Object.hasOwn(at, key)) return null;
    at = (at as Record<string, unknown>)[key];
  }
  return at ?? null;
}

/**
 * A player's profile picture (#31, the owner's unless named, by id or username): as last seen, and
 * when; none before a profile of theirs was seen since game-bots 0.69.0 (src/profile-picture.ts).
 */
export function profilePictureOf(s: LoreState, player?: string): ProfilePictureView | null {
  const key = keyOfQuery(s, player);
  const p = key === null ? null : playerOf(s, key);
  if (key === null || p === null) return null;
  const k = keyIn(s, key) ?? key;
  return profilePictureView(refOfKey(k), p.picture);
}

/**
 * A player's stat now (the owner's unless named), by its dotted path (`xp`, `coins`,
 * `skills.Stoccaggio`): its value there, whether it is exact, and when it changed; null before a
 * profile, or for a stat it does not hold. Own properties only.
 */
export function statOf(
  s: LoreState,
  stat: string,
  player?: string
): { value: unknown; exact: boolean; as_of: string } | null {
  const name = keyOfQuery(s, player);
  const stats = name === null ? undefined : playerOf(s, name)?.stats;
  const [head, ...path] = stat.split('.');
  if (stats === undefined || head === undefined || !Object.hasOwn(stats, head)) return null;
  const held = stats[head] as { value: unknown; exact: boolean; as_of: string };
  let at: unknown = held.value;
  for (const key of path) {
    if (typeof at !== 'object' || at === null || !Object.hasOwn(at, key)) return null;
    at = (at as Record<string, unknown>)[key];
  }
  return { value: at ?? null, exact: held.exact, as_of: held.as_of };
}

/** The accumulo as the state keeps it (`state.accumulo()`). */
export const accumuloOf = (s: LoreState): Accumulo => s.accumulo;

/** The ban of a player (the owner, unless named), if the state holds one: it may have ended by now. */
export function banOf(s: LoreState, player?: string): Ban | null {
  const name = keyOfQuery(s, player);
  return name !== null && Object.hasOwn(s.bans, name) ? (s.bans[name] ?? null) : null;
}

/**
 * The freshness an event gives the sections it touched: a `delta` of each it changed, and for a
 * turn cut off, an `uncertain` inventory (it may have gained what the reply lost).
 */
export function freshness(e: BusEvent, changed: readonly string[]): Partial<Record<string, Mark>> {
  const marks: Partial<Record<string, Mark>> = Object.fromEntries(
    changed.map((c): [string, Mark] => [c, 'delta'])
  );
  const o = e.type === TURN_EVENT ? outcomeOf(e) : undefined;
  if (o?.kind === 'nothing' && o.reason === 'truncated') marks['inventory'] = 'uncertain';
  return marks;
}

/** How many of each item the owner holds, as the state estimates it. */
export function held(s: LoreState): Record<string, number> {
  return Object.fromEntries(
    Object.entries(s.inventory.items).flatMap(([n, h]) => (h.qty > 0 ? [[n, h.qty]] : []))
  );
}
