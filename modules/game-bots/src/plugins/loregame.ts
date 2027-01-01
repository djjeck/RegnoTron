/**
 * The `loregame` parser plugin: @LoreGameBot's answers to the owner's turns, on the base of
 * @megabottron1999/turns/turn-parser.ts and the grammar of modules/game-bots/src/replies.ts.
 *
 * It replies to the command and names nobody: a reply to one of the owner's turns is read (an item,
 * a fight lost or the item lost, a "too soon", a reply cut off at Telegram's limit, each with its
 * place, fight and level-up), and one it cannot read is claimed and unread (drift).
 * In private, a reply to a message it does not know (a turn sent an instant before the actor
 * learnt its id) still counts when it reads as a turn's outcome. Its rest: 15 minutes, 30 after a
 * fight lost, or the wait it states.
 *
 * It reads, and keeps nothing of when a command may be played (MegaBotTron1999's bot-os.md D141):
 * that is `loregame-state`'s readiness, reduced from these events.
 *
 * **The accumulo** (docs/game-bots.md §5.2), a command a shell player plays: the parser names
 * `/accumulo` in its vocabulary, with `/acc` its alias (its mechanics are the state's), and a turn
 * that finds it full carries the line
 * "🔋 /accumulo pronto!", which the outcome of `loregame.turn` has as `accumulo`; and the bot's
 * answer to the owner's `/accumulo` (in private, or the one that follows the command in the
 * group) is published as `loregame.accumulo`, for `loregame-state` to count against.
 *
 * **The training** (docs/game-bots.md §5.3), `/allenati`, a command a shell player plays: named in
 * the vocabulary (its cooldown of a day is the state's mechanics), its answer read (a training, or
 * a "too soon" with the wait left); and every player's answer, the owner's included, published as
 * `loregame.training`, paired as the accumulo's are, since the bot's success replies to nothing.
 *
 * **Pairing** (MegaBotTron1999's D248, game-bots 0.71.2): a message of the bot's that replies to
 * none of the owner's sends answers the one the accumulo's or the training's watch paired it with
 * (`loregamePairing`): the owner's answer in the group, a message of the bot's own, is then
 * `loregame.answer` too, as in private, and another player's is none of the owner's. Any other
 * message answers, in private, the chat's last send (`firstInPrivate`); in the group, none. The
 * watches hear each message, and each send told, before the shell's parser, so that it pairs as they
 * did.
 *
 * **Level-ups** (docs/game-bots.md §5.4): any message of the bot's that ends in one, whatever
 * brought it (a turn, a training, anything else), is published as `loregame.levelUp`, for the player
 * it is about: the owner's in private, else the sender of the message it replies to, else the player
 * whose training it paired. One the parser cannot place is no one's.
 *
 * **Profiles** (docs/game-bots.md §5.5): the answer to `/info`, `/me` or `/info <player>` names its
 * player on its first line, so any profile of the bot's, in any chat, is published as
 * `loregame.profile` for that player, the owner's when it names the account, with its message's id
 * and what it carries besides its text (`media`: a photo, the player's profile picture, #31).
 *
 * **Skills and equipment** (docs/game-bots.md §5.6, §5.7): the `/abilita` menu and the answers to
 * `/equipaggia` that change or list the equipment, each the player's whose command it replies to,
 * as `loregame.skills` and `loregame.equipment`. The menu is followed as its buttons change it: the
 * parser asks for edits (MegaBotTron1999's D144), of the menu alone.
 *
 * **The inventory and the places** (docs/game-bots.md §5.8, §5.9): `/zaino` and `/i`, a page at a
 * time (its pages are its edits, its buttons tell which), as `loregame.inventory`; `/vai` and `/v`,
 * as `loregame.travel`; and any place's requirements the bot states (a refusal, `/requisiti`), as
 * `loregame.requirements`, with the guardians made where it tells them. A
 * neutralizing ticket used (its answer names its player) and, in private, the owner's neutrality
 * ended, as `loregame.neutral`.
 * A gift (`/give`, `/dai`, `/paga`, §5.10), paired with its giver as the accumulo's answers are, or
 * the owner's notice in private of one received, as `loregame.gift`: each of the owner's once, its
 * answer and its notice being one gift.
 *
 * **The market** (docs/game-bots.md §5.11): every company's value, from each update (the bot's own,
 * or one its developer forced) and each market listed, as `loregame.market`; and, paired with the
 * player's command as the accumulo's answers are, the investments a listing shows them
 * (`loregame.investments`), an investment (`loregame.invest`) and a withdrawal
 * (`loregame.cashout`); and any company's page (`/azienda`), as `loregame.company`.
 *
 * **The shop** (docs/game-bots.md §5.12): every listing of the shop's (`/negozio`, `/shop`), in any
 * chat, the player who asked named by it, as `loregame.shop`: the day's items, the same for everyone,
 * each marked bought or not by that player. A listing its buttons edit back into one is read again.
 * `/negozio` is in the vocabulary, so the shell pairs the owner's send with its listing.
 *
 * **The ingredient picker** (docs/game-bots.md §5.14): the items `/generaricetta`'s menu names, on
 * its buttons and in its text, whoever's it is, as `loregame.ingredients`, at its first message and
 * at each edit that names one it had not, or shows a page it had not with nothing selected
 * (`src/ingredients.ts`), with the page it is: what a complete look at the menu is made of (§6.11).
 *
 * **A reset of the game** (docs/game-bots.md §5.9, #28): the bot's `Reset completato!`, in any
 * chat, is published as `loregame.reset` (`chat`, `message`), live or replayed; the question before
 * it (`Stai per resettare TUTTO...`) is none. `loregame-state` takes it as the season's start.
 *
 * **A `/usa` answered with a picture** (docs/game-bots.md §5.13, #33): an item made usable that
 * holds one answers the player's `/usa <text>` with it, in reply to the command, naming nothing; each
 * such answer, and each edit of it, is published as `loregame.usePicture` with the typed text, for
 * `loregame-state` to find the item by; so is a text whose link preview shows a picture (#36), with
 * the preview's URL, which the bot gives as a message of its own, not a reply: paired with the one
 * `/usa` waiting in its chat (#37, `src/uses.ts`). An item made usable's outcome carries what it holds
 * (`what`) and its content, the player's message the flow took (`content`).
 *
 * **Bans** (docs/game-bots.md §5): the bot answers a banned player's every message with the ban.
 *
 * - To the owner's turn, it is an outcome (`banned`, with its `until`), declared a refusal
 *   (bot-os.md D98), not an `ok`; `loregame-state` holds the commands until it ends (the outbox
 *   holds nothing back, D142).
 * - The parser also watches every message of the chats it reads for bans (`src/bans.ts`), the
 *   owner's and the group's players' (named by the message the bot replies to), and publishes
 *   `loregame.ban` and `loregame.unban` when one starts, changes or ends, `loregame-state` keeps
 *   them, and holds every command of the owner's readiness while the owner is banned, so that the
 *   shell's player, which asks the state before each command, sends nothing.
 *
 * **Generator flows** (docs/game-bots.md §5.13, #27): while a player is in a `/genera…` flow the bot
 * takes their messages, from any chat, as its input, a command too. The parser follows every
 * player's (`src/flows.ts`), across the chats it reads, and publishes `loregame.flow` when one opens
 * or closes, never at each step; it keeps them across restarts, as the bans. `loregame-state` holds
 * every command of the owner's readiness while the owner's is open, as during a ban. A command the
 * owner sends while theirs waits for input (open at a prompt, a picker or a retry) is its input, not
 * a turn (since 0.66.1): the shell's parser never hears it, so no `loregame.sent` is published, and
 * no watch waits for its answer; one a player sends then is treated so too, with a warning. **A
 * refusal** in a player's flow, one that ends it or keeps it open, is published whole as
 * `loregame.flowRefused` with why and its amounts (`src/refusals.ts`), after its confirmation too,
 * where no flow opens or closes; one several players' could be of names each of them, and an answer
 * in a flow in no format known (`src/formats.ts`) is told as `unread`.
 *
 * **What waits for its outcome** (a generator's confirmation, a recipe's preview) is kept in the
 * parser's store, each with its own 15 minutes, and so are the messages an answer in a flow may
 * still be to (`flow-said`), so that a creation a restart falls into is published all the same. An
 * outcome whose confirmation no template reads is given to its flow's player where that is sure
 * (`src/claims.ts`); one whose player is not known is published of none, never dropped.
 *
 * **Messages come out of order** (src/order.ts): an outcome whose confirmation, player or content is
 * not heard yet is held a moment (`HOLD_MS`) for them, then published with what is known; and what
 * an item made usable holds, told by a message heard later still, is published as
 * `loregame.content`.
 */
import { type Inbound, ME, type Plugin, type TimerHandle } from '@megabottron1999/core';
import {
  type BotMessage,
  firstInPrivate,
  isPrivate,
  type Pairing,
  type SentCommand,
  type TurnOutcome,
  type TurnParserInterface,
  turnParserPlugin,
  type TurnReading,
} from '@megabottron1999/turns/turn-parser.ts';
import { z } from 'zod';
import {
  ACCUMULO,
  ACCUMULO_COMMANDS,
  accumuloReading,
  type AccumuloReply,
  AccumuloWatch,
  parseAccumulo,
} from '#src/accumulo.ts';
import { HOLD_MS, type LateAnswer, type PlayerAnswer } from '#src/answer-watch.ts';
import { BanWatch, type Heard } from '#src/bans.ts';
import { authorshipOf, type Claim } from '#src/claims.ts';
import { parseEquip } from '#src/equipment.ts';
import { type Flow, type FlowHeard, FlowWatch, type KeptSaid } from '#src/flows.ts';
import { isKnownFormat } from '#src/formats.ts';
import {
  BOX,
  contentSchema,
  FLOW_COMMANDS,
  FLOW_KINDS,
  GenerationWatch,
  parseBox,
  parseGenerated,
  pictureKindOf,
  previewPictureOf,
  soughtSchema,
  USE_COMMAND,
  USE_MEDIA,
  type Waiting,
} from '#src/generators.ts';
import { GiftWatch, type PlayerGift } from '#src/gifts.ts';
import { type Health, HEALTH_STATES, type HealthKept, HealthWatch } from '#src/health.ts';
import { parsePicker, parsePickerPage, PickerWatch } from '#src/ingredients.ts';
import { pageOf, parseInventory } from '#src/inventory.ts';
import {
  CASHOUT_COMMANDS,
  ForcedWatch,
  INVEST_COMMANDS,
  MARKET_COMMANDS,
  type MarketReply,
  MarketWatch,
  parseMarket,
} from '#src/market.ts';
import { compare } from '#src/order.ts';
import {
  parseNeutrality,
  parseTravel,
  placeRequirements,
  type Requirements,
  REQUIREMENTS_COMMANDS,
} from '#src/places.ts';
import { isId, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';
import { PlayerWatch } from '#src/players.ts';
import { parseProfile } from '#src/profile.ts';
import {
  parseRecipeCreated,
  parseRecipeMade,
  parseRecipeNeeds,
  parseRecipes,
  RecipeWatch,
  type WaitingPreview,
} from '#src/recipes.ts';
import { REFUSAL_REASONS, refusalOf } from '#src/refusals.ts';
import {
  type LoreAccumulo,
  LOREGAMEBOT,
  loreRestMs,
  parseLoreGameBot,
  splitLevelUp,
  TURN_COMMANDS,
} from '#src/replies.ts';
import { parseShop, PurchaseWatch, SHOP, SHOP_COMMANDS, type ShopListing } from '#src/shop.ts';
import { parseSkillMenu } from '#src/skills.ts';
import {
  parseTraining,
  TRAINING,
  TRAINING_COMMANDS,
  trainingReading,
  type TrainingReply,
  TrainingWatch,
} from '#src/training.ts';
import { UseWatch } from '#src/uses.ts';
import { type Holding, type UtilityStep } from '#src/utility-content.ts';

export const LOREGAME_PARSER = 'loregame';
/**
 * @LoreGameBot's vocabulary (MegaBotTron1999's D140, D141): its turn, by its own command first and
 * its aliases after; the accumulo, by its full name, with `/acc` its alias, as the bot takes
 * both; the training; `/requisiti` (`/req`), a place's requirements, which any player may ask
 * at any time; and the shop, `/negozio` (`/shop`). The parser's, and given to `loregame-state`'s
 * readiness too.
 */
export const LOREGAME_VOCABULARY = {
  bot: LOREGAMEBOT,
  turnCommands: TURN_COMMANDS[LOREGAMEBOT],
  commands: {
    [ACCUMULO]: { aliases: ACCUMULO_COMMANDS.slice(1) },
    [TRAINING]: { aliases: TRAINING_COMMANDS.slice(1) },
    [REQUIREMENTS_COMMANDS[0] as string]: { aliases: REQUIREMENTS_COMMANDS.slice(1) },
    [SHOP_COMMANDS[0] as string]: { aliases: SHOP_COMMANDS.slice(1) },
  },
};
/** Every form of `names` a player may send (D139, D140): each bare, then addressed to the bot. */
const formsOf = (names: readonly string[]): string[] => [
  ...names,
  ...names.map((c) => `${c}@${LOREGAMEBOT}`),
];
/** The events that tell a player's ban started or changed, and ended. */
export const BAN_EVENT = `${LOREGAME_PARSER}.ban`;
export const UNBAN_EVENT = `${LOREGAME_PARSER}.unban`;
/** The event that tells how the bot answered the owner's `/accumulo`. */
export const ACCUMULO_EVENT = `${LOREGAME_PARSER}.accumulo`;
/** The event of every player's level-up the parser can place, the owner's included (§5.4). */
export const LEVEL_UP_EVENT = `${LOREGAME_PARSER}.levelUp`;
/** The commands whose answers name nobody, and the events of every player's (§5.6, §5.7). */
const SKILLS_COMMAND = '/abilita';
const EQUIP_COMMAND = '/equipaggia';
export const SKILLS_EVENT = `${LOREGAME_PARSER}.skills`;
const INVENTORY_COMMAND = '/zaino';
const INVENTORY_ALIAS = '/i';
/** The inventory listings remembered, to name a later page's player. */
const KEPT_LISTINGS = 200;
const TRAVEL_COMMAND = '/vai';
const TRAVEL_ALIAS = '/v';
/** The events of every player's move or place (§5.9), and of every place's requirements. */
export const TRAVEL_EVENT = `${LOREGAME_PARSER}.travel`;
export const REQUIREMENTS_EVENT = `${LOREGAME_PARSER}.requirements`;
/** A known person seen under a new username (D167): the state renames what it keeps of them. */
export const RENAMED_EVENT = `${LOREGAME_PARSER}.renamed`;
/** The event of every player's gift (`/give`, `/dai`, `/paga`, §5.10). */
export const GIFT_EVENT = `${LOREGAME_PARSER}.gift`;
/** The event of a player neutralized by a ticket, or of the owner's neutrality ended (§5.9). */
export const NEUTRAL_EVENT = `${LOREGAME_PARSER}.neutral`;
/** The event of every player's inventory listing, or page of one (§5.8). */
export const INVENTORY_EVENT = `${LOREGAME_PARSER}.inventory`;
export const EQUIPMENT_EVENT = `${LOREGAME_PARSER}.equipment`;
/** The event of every player's profile the account reads, the owner's included (§5.5). */
export const PROFILE_EVENT = `${LOREGAME_PARSER}.profile`;
/** The event of every player's answer to `/allenati`, the owner's included (§5.3). */
export const TRAINING_EVENT = `${LOREGAME_PARSER}.training`;
/** The events of every player's turns and `/accumulo`, the owner's included (§6.1). */
export const PLAYER_TURN_EVENT = `${LOREGAME_PARSER}.playerTurn`;
export const PLAYER_ACCUMULO_EVENT = `${LOREGAME_PARSER}.playerAccumulo`;
/** The market's events (§5.11): the values; a player's investments, investment, withdrawal; a company. */
export const MARKET_EVENT = `${LOREGAME_PARSER}.market`;
export const INVESTMENTS_EVENT = `${LOREGAME_PARSER}.investments`;
export const INVEST_EVENT = `${LOREGAME_PARSER}.invest`;
export const CASHOUT_EVENT = `${LOREGAME_PARSER}.cashout`;
export const COMPANY_EVENT = `${LOREGAME_PARSER}.company`;
/** The event of every shop listing (§5.12), whoever asked. */
export const SHOP_EVENT = `${LOREGAME_PARSER}.shop`;
/** The event of every generator used (§5.13), and of an item `/usa` consumed (the box). */
export const GENERATED_EVENT = `${LOREGAME_PARSER}.generated`;
export const USED_EVENT = `${LOREGAME_PARSER}.used`;
/** The event of a player's `/usa` the bot answered with a picture (#33; its own message, #37). */
export const USE_PICTURE_EVENT = `${LOREGAME_PARSER}.usePicture`;
/** The event of what an item made usable holds, told by a message heard after it was published. */
export const CONTENT_EVENT = `${LOREGAME_PARSER}.content`;
/** The events of the recipes (§5.14): a player's list, a recipe's needs, a recipe made. */
export const RECIPES_EVENT = `${LOREGAME_PARSER}.recipes`;
export const RECIPE_EVENT = `${LOREGAME_PARSER}.recipe`;
export const RECIPE_MADE_EVENT = `${LOREGAME_PARSER}.recipeMade`;
/** The event of the items `/generaricetta`'s ingredient picker names (§5.14). */
export const INGREDIENTS_EVENT = `${LOREGAME_PARSER}.ingredients`;
/** The event of each change of the bot's health (§5.16, src/health.ts). */
export const HEALTH_EVENT = `${LOREGAME_PARSER}.health`;
/** The store's document of the health, kept across a restart. */
const HEALTH_DOC = 'health';
/** The event of every purchase at the shop (§5.12), as its listing's edits tell it. */
export const PURCHASE_EVENT = `${LOREGAME_PARSER}.purchase`;
/**
 * The event of a reset of the game (§5.9, #28): the bot's `Reset completato!`, which answers the
 * admin's confirmed reset. The question before it (`Stai per resettare TUTTO...`) is none.
 */
export const RESET_EVENT = `${LOREGAME_PARSER}.reset`;
/** The bot's whole message that tells a reset done. */
export const RESET_DONE = 'Reset completato!';
/** The store's document of the bans it knows. */
const BANS_DOC = 'bans';
/** How many of the watches' pairings of the owner's answers the parser keeps for its pairing. */
const KEPT_PAIRED = 200;
/**
 * The event of a player's generator flow opened or closed (§5.13, #27): while the owner's is open,
 * `loregame-state` holds every command.
 */
export const FLOW_EVENT = `${LOREGAME_PARSER}.flow`;
/** The event of a refusal in a player's generator flow: why, and its amounts. */
export const FLOW_REFUSED_EVENT = `${LOREGAME_PARSER}.flowRefused`;
/** The store's document of what waits for its outcome, kept across a restart. */
const WAITING_DOC = 'waiting';
/** The store's document of the messages the bot may still answer in a flow, kept across a restart. */
const SAID_DOC = 'flow-said';
/** The store's document of the players' flows it follows, kept across a restart. */
const FLOWS_DOC = 'flows';
/** How long, on the messages' times, a message heard late may still change a content published. */
const LATE_CONTENT_MS = 5 * 60_000;

/** An outcome of a generator, or of a recipe's creation, as far as its event needs its message. */
type Outcome = Pick<Inbound, 'chat' | 'private' | 'id' | 'time' | 'text' | 'media' | 'playback'>;

/** A ban, as an answer to a command other than the turn: nothing spent, every command held. */
const bannedReading = (until: number): TurnReading => ({
  outcome: { kind: 'nothing', bot: LOREGAMEBOT, reason: 'cooldown', banned: until } as TurnOutcome,
});

/**
 * The owner's command a watch of the parser's paired a message of the bot's with
 * (`src/answer-watch.ts`): its name, as the spec's vocabulary names it, and when it was sent.
 */
export interface PairedCommand {
  command: string;
  t: number;
}

/**
 * How the parser pairs a message of the bot's that replies to none of the owner's sends
 * (MegaBotTron1999's D248): with the send the parser's own watches paired it with (`paired`, by the
 * message's chat; an answer to `/accumulo` or to `/allenati`, which the bot gives in the group in a
 * message of its own, in the order of the commands, every player's it heard counted), if that one
 * is still unanswered; else, in private, with the chat's last send, unanswered and at most two
 * minutes older (`firstInPrivate`, the rule before D248); in the group, with none: what the bot
 * says there of its own is no answer of the owner's that the watches did not pair.
 */
export function loregamePairing(
  paired: (chat: string, m: BotMessage) => PairedCommand | undefined
): Pairing {
  return (m, sends) => {
    const chat = sends[0]?.chat;
    const to = chat === undefined ? undefined : paired(chat, m);
    const send =
      to === undefined
        ? undefined
        : sends.find((s) => !s.answered && s.command === to.command && s.t === to.t);
    return send ?? firstInPrivate(m, sends);
  };
}

/**
 * The parser, its bot's answers paired by `pair` (D248): each node's by its own watches (`create`).
 * Its manifest is the same whatever the pairing.
 */
const parserWith = (pair: Pairing): Plugin =>
  turnParserPlugin({
    id: LOREGAME_PARSER,
    description: "@LoreGameBot's answers to the owner's turns: the items, the fights, and its rest",
    ...LOREGAME_VOCABULARY,
    pair,
    read: readLoreGameBot,
  });

/** What the parser reads of a message of the bot's, as the shell's parser hands it. */
function readLoreGameBot(m: BotMessage): TurnReading {
  // By its name, whichever alias was sent (D140).
  if (m.command === SHOP) {
    // The shop's listing (§5.12): a success, which holds `/negozio` until midnight. Its items are
    // `loregame.shop`'s, published for any listing in any chat, paired or not.
    if (parseShop(m.text) !== undefined)
      return { outcome: { kind: 'shop', bot: LOREGAMEBOT } as TurnOutcome };
    const outcome = parseLoreGameBot(m.text);
    return outcome.kind === 'banned' ? bannedReading(outcome.until) : { unread: true };
  }
  if (m.command === ACCUMULO || m.command === TRAINING) {
    // The answer to the owner's /accumulo (used, the success, or a "too soon" of some kind), or
    // to their /allenati (a training, or a "too soon").
    if (m.command === ACCUMULO) {
      const said = parseAccumulo(m.text);
      if (said !== undefined) return accumuloReading(said);
    } else {
      const said = parseTraining(m.text);
      if (said !== undefined) return trainingReading(said);
    }
    const outcome = parseLoreGameBot(m.text);
    // Banned: nothing spent; the ban holds every command (`loregame-state`'s readiness).
    return outcome.kind === 'banned' ? bannedReading(outcome.until) : { unread: true };
  }
  if (!m.answers && !(m.private && m.replies)) return undefined;
  const outcome = parseLoreGameBot(m.text);
  if (outcome.kind === 'unknown') return m.answers ? { unread: true } : undefined;
  const restMs = loreRestMs(outcome);
  // The bot's own line (one copy: a story may quote it) says the accumulo is full.
  const full = (outcome as { accumulo?: LoreAccumulo }).accumulo?.sure === true;
  return {
    outcome,
    ...(restMs === undefined ? {} : { restMs }),
    ...(full ? { unlocks: ['/accumulo'] } : {}),
  };
}

/** The parser's manifest: the pairing of a node's parser is its own watches' (`create`). */
const parser: Plugin = parserWith(firstInPrivate);

/**
 * A person, as every event names them (src/player-ref.ts, game-bots 0.67.0): by their stable id
 * alone once the account knows it, else by their username alone, as the group and the bot's texts
 * name them; never both. None only for the owner, while the account knows neither.
 */
const player = playerRefSchema
  .nullable()
  .describe(
    'The player: their id, else their username; none only for the owner while the account knows neither'
  );
const named = { player };
/**
 * The fields of an answer the bot held back (`src/answer-watch.ts`): it came long after its
 * command, replayed after an outage or a stall. The bot applies it when it answers, so the event is
 * at the answer's time; `asked` is the command's.
 */
const lateFields = {
  replayed: z
    .literal(true)
    .optional()
    .describe(
      'Answered more than a minute after its command: replayed after an outage, or a stall'
    ),
  asked: z.number().optional().describe('replayed: when its command was sent (ms)'),
};
/**
 * When the message of an event read from an edit was first sent: the event's time is the edit's, and
 * a message edited may repeat what it said before.
 */
const sentField = z
  .number()
  .optional()
  .describe('Read from an edit: when its message was first sent (ms); absent otherwise');
/** The time `m` was first sent, of an edit alone. */
const sentOf = (m: Pick<Inbound, 'time' | 'edited'>) =>
  m.edited === undefined ? {} : { sent: m.time };
/** The late fields of a paired answer, if it was held back. */
const lateOf = (a: { replayed?: true; asked?: number } | undefined) =>
  a?.replayed === true && a.asked !== undefined ? { replayed: true as const, asked: a.asked } : {};
const banEvent = z
  .object({
    chat: z.string(),
    ...named,
    until: z.number().describe('When the ban ends, as the bot states it (ms)'),
    owner: z.boolean().describe('The player is the owner of the account'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's ban, new or changed, as @LoreGameBot said it");
const unbanEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean(),
    playback: z.literal(true).optional(),
  })
  .describe(
    'A banned player served again by @LoreGameBot: their ban is over (it lifts them early)'
  );

const healthEvent = z
  .object({
    state: z.enum(HEALTH_STATES).describe('Answering, silent, gone, or replaying what it missed'),
    reason: z.string().describe('What moved it'),
    latency: z.number().optional().describe("The bot's last reply's latency, if known (ms)"),
  })
  .describe("The bot's health changed: whether it is answering now (docs/game-bots.md §5.16)");

const accumuloEvent = z
  .object({
    chat: z.string(),
    result: z
      .enum(['short', 'idle', 'used', 'locked'])
      .describe(
        'Not yet, full but nothing to zero, used (the next /lore has no rest), or under the level'
      ),
    count: z.number().optional().describe("The bot's counter: turns since the last use"),
    max: z.number().optional().describe('How many turns it needs, as the bot states it'),
    level: z.number().optional().describe('locked: the level it asks'),
    ...lateFields,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("How @LoreGameBot answered the owner's /accumulo");

const trainingEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    result: z.enum(['trained', 'soon']).describe('Trained, or too soon'),
    gym: z.string().nullable().optional().describe("trained: the faction's gym, none without one"),
    learned: z.number().optional().describe('trained: the "+N" it taught'),
    extra: z
      .number()
      .optional()
      .describe('trained: how much of the "+N" Calistenico added ("+N extra"); 0 without'),
    levelUp: z
      .looseObject({ level: z.number() })
      .optional()
      .describe("trained: the level-up it brought, as a turn's (src/replies.ts's LoreLevelUp)"),
    retryMs: z.number().optional().describe('soon: the wait left, as the bot states it (ms)'),
    ...lateFields,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("How @LoreGameBot answered a player's /allenati: any player's the account reads");

const levelUpEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    level: z.number().describe('The level reached'),
    coins: z.number().describe('The coins it gives'),
    skillPoints: z.number().describe('The /abilita points it gives'),
    items: z
      .array(
        z.object({
          item: z.string(),
          qty: z.number(),
          rarity: z.string(),
          tags: z.array(z.string()),
        })
      )
      .describe('The items it gives'),
    other: z.array(z.string()).describe('Lines of its list read as none of the above'),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's level-up, whatever brought it: any player's the account can place");

const equipped = z
  .object({
    item: z.string(),
    level: z.object({ low: z.number(), high: z.number() }).nullable(),
  })
  .nullable();
const profileEvent = z
  .object({
    chat: z.string(),
    player: player.describe('The player it names (by username, resolved to their id if known)'),
    owner: z.boolean().describe('It names the account'),
    company: z.string().nullable(),
    level: z.number(),
    xp: z.number().describe('"⚔️": the XP they hold'),
    progress: z.number().nullable().describe("The bar's percentage towards the next level"),
    alignment: z.enum(['Bene', 'Male', 'Neutrale']),
    episode: z.number().describe('"Episodio": the turns they took'),
    recipes: z.number().nullable(),
    coins: z.number(),
    obsession: z.object({ item: z.string(), count: z.number() }).nullable(),
    equipment: z.object({ armour: equipped, amulet: equipped, weapon: equipped }),
    skills: z.record(z.string(), z.number()).describe('By name, their level (1–5)'),
    effects: z.array(z.object({ name: z.string(), leftMs: z.number().nullable() })),
    titles: z.array(z.string()),
    location: z.object({ name: z.string(), code: z.string() }).nullable(),
    unread: z.array(z.string()).describe('Its lines the grammar could not read'),
    message: z.string().nullable().describe("The profile's message id (its picture's, #31)"),
    media: z
      .string()
      .nullable()
      .describe(
        "What its message carries besides its text, as the connector says (`photo`: the player's profile picture, #31); none: nothing"
      ),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "A player's profile (/info, /me), as @LoreGameBot gave it: any player's the account reads"
  );

const skillsEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    skills: z
      .array(
        z.object({
          name: z.string(),
          level: z.number().describe('0 (Ø) to its max'),
          max: z.number(),
          effect: z
            .object({ value: z.number(), unit: z.enum(['%', '']), what: z.string() })
            .describe('What it gives at its level, as the bot states it'),
        })
      )
      .describe('Every skill the menu lists, those at no level too'),
    points: z.number().describe('"Punti disponibili": the points left to spend'),
    edited: z
      .literal(true)
      .optional()
      .describe('The menu as a button pressed changed it (an edit, MegaBotTron1999 D144)'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "A player's skills menu (/abilita), as @LoreGameBot gave it, before any button pressed"
  );
const placeSchema = z.object({ name: z.string(), code: z.string() });
const requiredItem = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  level: z.object({ low: z.number(), high: z.number() }).nullable(),
});
const travelEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    kind: z
      .enum(['arrived', 'here', 'refused'])
      .describe('Arrived at `place`, is at it (/v), or was refused it'),
    place: placeSchema,
    consumed: z
      .array(requiredItem)
      .optional()
      .describe('arrived: the items entering took, one each'),
    requirements: z
      .object({
        level: z.number().nullable(),
        items: z.array(requiredItem),
        guardians: z.array(z.string()),
        met: z
          .array(z.string())
          .nullable()
          .describe(
            'refused: the guardians already made, by anyone ("Hai già:"); none if not told'
          ),
      })
      .nullable()
      .optional()
      .describe("here, refused: the place's requirements"),
    exits: z
      .array(placeSchema.extend({ locked: z.boolean() }))
      .optional()
      .describe('here: where they can go, each locked to them or not'),
    answer: z
      .string()
      .nullable()
      .describe("The bot's answer's message id, if known: a photo of the place (§5.9)"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's move (/vai) or place (/v), as @LoreGameBot answered it");
const requirementsEvent = z
  .object({
    chat: z.string(),
    place: placeSchema,
    level: z.number().nullable().describe('The level it asks'),
    items: z.array(requiredItem).describe('The items it takes at the arrival, one each'),
    guardians: z
      .array(z.string())
      .describe(
        '"Almeno un guardiano [generato da] [<code>]": one made there by anyone, consumed by none'
      ),
    met: z
      .array(z.string())
      .nullable()
      .describe(
        'Of `guardians`, those already made, by anyone ("Hai già:", the same for every player); none if the block is not split'
      ),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A place's requirements, wherever @LoreGameBot states them");
const neutralEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    kind: z
      .enum(['neutralized', 'restored'])
      .describe('A ticket used (10 hours more of "Neutralizzato"), or the neutrality ended'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's neutrality, as @LoreGameBot told it (a ticket used; its end, in private)");
const renamedEvent = z
  .object({
    playerId: z.string().describe("The person's stable id"),
    playerName: z.string().nullable().describe('Their username now; none if they dropped it'),
    previousName: z.string().nullable().describe('The username they had; none if they had none'),
  })
  .describe('A person the account knows, seen under a new username (D167)');
const giftEvent = z
  .object({
    chat: z.string(),
    player: player.describe('Who gave it'),
    owner: z.boolean().describe('The giver is the owner of the account'),
    kind: z.enum(['item', 'coins']),
    to: player.describe(
      'Who received it: their id, else their username as the giver named them; none only for the owner while the account knows neither'
    ),
    toOwner: z.boolean().describe('The receiver is the owner of the account'),
    item: z.string().optional(),
    qty: z.number().optional(),
    rarity: z.string().optional(),
    tags: z.array(z.string()).optional(),
    level: z.object({ low: z.number(), high: z.number() }).nullable().optional(),
    coins: z.number().optional(),
    answer: z
      .string()
      .nullable()
      .describe("The bot's message it was read from (its answer, or the owner's notice), if known"),
    ...lateFields,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's gift of items or coins (/give, /dai, /paga), as @LoreGameBot answered it");
const inventoryEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    filter: z.string().nullable().describe("/i's filter; none for the whole inventory"),
    items: z
      .array(
        z.object({
          item: z.string(),
          qty: z.number(),
          rarity: z.string(),
          tags: z.array(z.string()),
          level: z.object({ low: z.number(), high: z.number() }).nullable(),
        })
      )
      .describe("This page's items"),
    cut: z.boolean().describe('An item cut between this page and another, not read'),
    page: z
      .object({ first: z.boolean(), last: z.boolean() })
      .nullable()
      .describe('Which page its ◀️ ▶️ buttons say it is; none without them'),
    message: z.string().nullable().describe("The listing's message: its pages are its edits"),
    edited: z.literal(true).optional().describe('A page its buttons turned (an edit, D144)'),
    sent: sentField,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's inventory (/zaino, /i), or a page of it, as @LoreGameBot listed it");
const equipmentEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    kind: z
      .enum(['equipped', 'removed', 'listing'])
      .describe('An item equipped (replacing `removed`), taken off, or the slots listed'),
    item: z.string().optional(),
    removed: z.string().nullable().optional(),
    equipment: z
      .object({ armour: equipped, amulet: equipped, weapon: equipped })
      .optional()
      .describe('listing: the three slots'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("What @LoreGameBot's answer to a player's /equipaggia changed, or listed");

const back = z.literal(true).optional().describe('Read from history, not news: act on none');
const quote = z.object({
  company: z.string().describe('As the market names it, its emoji included'),
  value: z.number(),
  change: z.number().describe('Since the update before'),
  pct: z.number(),
  direction: z.enum(['up', 'down', 'flat']),
});
const marketEvent = z
  .object({
    chat: z.string(),
    via: z
      .enum(['update', 'forced', 'listing'])
      .describe("The bot's own update, one its developer forced, or a market listed to a player"),
    quotes: z.array(quote),
    playback: back,
  })
  .describe("The market's values, as @LoreGameBot quoted them");
const investmentsEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    positions: z
      .array(
        z.object({ company: z.string(), invested: z.number(), value: z.number(), pct: z.number() })
      )
      .describe('Every investment they have open; none: `[]`'),
    total: z
      .object({ invested: z.number(), value: z.number(), pct: z.number() })
      .nullable()
      .describe('Their totals; none with nothing open'),
    ...lateFields,
    playback: back,
  })
  .describe("A player's open investments, as the market listed them to them (/mercato, /borsa)");
const investEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    company: z.string(),
    amount: z.number().describe('Put in now'),
    invested: z.number().describe('All they have in it now'),
    entry: z.number().describe('The value it was entered at'),
    coins: z.number().describe('What they have left'),
    ...lateFields,
    playback: back,
  })
  .describe("A player's investment (/punta, /investi), as @LoreGameBot answered it");
const cashoutEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    all: z.boolean().describe('Every investment withdrawn at once'),
    positions: z
      .array(
        z.object({
          company: z.string(),
          amount: z.number().describe('Of what was invested'),
          cashed: z.number(),
          left: z
            .number()
            .nullable()
            .describe('What is still invested there, at its value; none: all taken'),
        })
      )
      .describe('Each investment withdrawn'),
    ...lateFields,
    playback: back,
  })
  .describe("A player's withdrawal (/riscuoti, /ritira), as @LoreGameBot answered it");
const companyEvent = z
  .object({
    chat: z.string(),
    name: z.string().describe('As its page names it: without its emoji'),
    size: z.number(),
    max: z.number(),
    leader: playerRefSchema.describe('Its leader: their id, else their username'),
    power: z.number().describe('Its combat level, its members summed'),
    members: z.array(
      z.object({
        player: playerRefSchema,
        faction: z.string().describe('Its emoji: 😇, 👿, 👤'),
        level: z.number(),
        power: z.number(),
      })
    ),
    value: z.number(),
    profile: z.string().nullable(),
    playback: back,
  })
  .describe("A company's page (/azienda), as @LoreGameBot showed it");

const shopEvent = z
  .object({
    chat: z.string(),
    player: player.describe('Who asked, as the listing names them'),
    owner: z.boolean().describe('The player is the owner of the account'),
    sagra: z
      .string()
      .nullable()
      .describe('The day\'s sagra, as the bot names it ("della pigna"); none on an ordinary day'),
    items: z
      .array(
        z.object({
          item: z.string(),
          rarity: z.string(),
          tags: z.array(z.string()),
          price: z.number().describe('In coins (₭)'),
          bought: z.boolean().describe('The player who asked has already bought it (✅)'),
        })
      )
      .describe("The day's items, in the listing's order: the same for every player"),
    message: z.string().nullable().describe("The listing's message's id in its chat, if known"),
    edited: z.literal(true).optional().describe('A listing its buttons edited (D144)'),
    sent: sentField,
    playback: back,
  })
  .describe("What @LoreGameBot's shop sells today (/negozio, /shop), as listed to a player");

const purchaseEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    item: z.string(),
    rarity: z.string(),
    tags: z.array(z.string()),
    price: z.number().describe('In coins (₭)'),
    qty: z.number(),
    message: z.string().nullable().describe("Its listing's message's id in its chat, if known"),
    sent: sentField,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's purchase at the shop, confirmed with its listing's buttons");

const listedItem = z.object({
  item: z.string(),
  rarity: z.string(),
  tags: z.array(z.string()),
  level: z.object({ low: z.number(), high: z.number() }).nullable(),
});
const generatedEvent = z
  .object({
    chat: z.string(),
    player: playerRefSchema
      .nullable()
      .describe(
        'Whose it is, as every player here; none if not known: no confirmation (or preview) of it was heard, or whose it was could not be told'
      ),
    owner: z.boolean().describe('The player is the owner of the account'),
    kind: z
      .enum(FLOW_KINDS)
      .describe(
        'What its generator made: one of its kind consumed; a recipe (`/generaricetta`, game-bots 0.62.0)'
      ),
    name: z
      .string()
      .nullable()
      .describe(
        'What it named (an item made usable, the one its confirmation named); none for a story'
      ),
    text: z
      .string()
      .nullable()
      .optional()
      .describe(
        "A story's text, as its confirmation recited it (#20); a recipe's description, as its preview gave it (#24); none for another kind"
      ),
    code: z
      .string()
      .nullable()
      .describe(
        "An item's rarity, a guardian's level, a season's or a story's place, a recipe's level"
      ),
    gained: listedItem
      .nullable()
      .describe('The item it gave (equipment assembled, a copy); a recipe, the item it makes'),
    used: z
      .array(listedItem.extend({ qty: z.number() }))
      .optional()
      .describe('A recipe: what it takes, each by how many (game-bots 0.62.0)'),
    reward: z.number().describe('Coins it gave'),
    cost: z.number().describe('Coins it cost beside its generator'),
    removed: z
      .enum(['Bene', 'Male', 'Neutrale'])
      .nullable()
      .describe('A season made: the faction whose season generators were all removed'),
    answer: z
      .string()
      .nullable()
      .describe(
        "The outcome's message id, if known: a season's and a story's carry their picture (§5.13)"
      ),
    confirmation: z
      .string()
      .nullable()
      .optional()
      .describe(
        "Its confirmation's message id, if known: a guardian's is a photo of it, the picture its player gave (game-bots 0.68.0, #31); a recipe's, its preview"
      ),
    media: z
      .string()
      .nullable()
      .optional()
      .describe(
        "What its outcome's message carries (`photo`: a season's or a story's picture), as the network says; none for nothing"
      ),
    what: z
      .string()
      .nullable()
      .optional()
      .describe(
        "An item made usable: what it holds, as its confirmation names it, in the bot's words (il messaggio, l'audio, lo script, la GIF, l'immagine); none if not named, or another kind (game-bots 0.70.0, #33)"
      ),
    tags: z
      .array(z.string())
      .optional()
      .describe("An item made: the tags its outcome gives after its rarity; another kind's: none"),
    level: z
      .object({ low: z.number(), high: z.number() })
      .nullable()
      .optional()
      .describe(
        'An item made: the level range its outcome gives, none without; absent for another kind'
      ),
    content: contentSchema
      .nullable()
      .optional()
      .describe(
        "An item made usable: its content, the player's message sent between the bot's question and its confirmation; none if not heard, or another kind (game-bots 0.70.0, #33)"
      ),
    sought: soughtSchema
      .optional()
      .describe(
        'An item made usable whose content was not heard, or is of another kind than its confirmation names: where to look for it'
      ),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's generator used, as @LoreGameBot told its outcome");
const contentEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    kind: z.literal('utility'),
    name: z.string().nullable().describe('The item made usable'),
    what: z.string().nullable().describe('What it holds, as its confirmation names it'),
    content: contentSchema
      .nullable()
      .describe('Its content, as it is known now; none if not heard'),
    sought: soughtSchema.optional().describe('Where to look for a content not heard'),
    answer: z.string().nullable().describe("Its outcome's message id"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    'What an item made usable holds, told anew by a message heard after `loregame.generated`: it replaces what that said'
  );
const usedEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    item: z.string().describe('The item used up'),
    found: z.array(listedItem).describe('What it gave'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("An item a player's /usa consumed (the moving box), and what it gave");
const usePictureEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    typed: z
      .string()
      .describe("The text after the player's /usa, as typed: an item's name, or part"),
    command: z
      .string()
      .describe(
        "The player's /usa's message id: the one the answer replies to, or was paired with (#37)"
      ),
    answer: z.string().describe("The bot's answer's message id"),
    media: z
      .enum(USE_MEDIA)
      .describe(
        "The picture it carries: a photo, a GIF (animation), a picture sent as a file, or a text's link preview with a picture (preview, #36)"
      ),
    url: z
      .string()
      .nullable()
      .optional()
      .describe("A preview's: its page's URL, as Telegram resolved it; none if not told (#36)"),
    pending: z
      .literal(true)
      .optional()
      .describe('A preview Telegram had not built yet: its picture asked for later (#36)'),
    edited: z.literal(true).optional().describe('An edit of the answer: its latest version'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "A player's /usa answered by @LoreGameBot with a picture, in reply to it (#33) or, a link preview's, in a message of its own paired with it (#37): an item made usable"
  );
const countedItem = listedItem.extend({ qty: z.number() });
const recipesEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    recipes: z
      .array(
        z.object({
          name: z.string(),
          level: z.number().describe('Its level, [L<n>]'),
          lacking: z.number().nullable().describe('How many items they lack; none for [*]'),
          starred: z.boolean().describe('[*]: not explained by the bot'),
        })
      )
      .describe('The recipes they can make, each as the list tells it'),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's recipes, as /ricetta lists them");
const recipeEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    name: z.string().describe('The recipe'),
    lacking: z.array(countedItem).describe('What they lack, each by how many'),
    held: z.array(countedItem).describe('What they hold of what it takes, each their whole count'),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe('What a recipe takes that a player lacks and holds, as /ricetta <name> tells it');
const recipeMadeEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    used: z.array(countedItem).describe('The items it took, each by how many'),
    made: countedItem.describe('The item it gave'),
    story: z
      .string()
      .nullable()
      .optional()
      .describe(
        "The bot's story of it (its `e …` line), as written; none if none (game-bots 0.61.0)"
      ),
    answer: z
      .string()
      .nullable()
      .optional()
      .describe("The bot's answer's message id, if known (game-bots 0.61.0)"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe('A recipe a player made: what it took and gave (it names no recipe), and its story');
const ingredientsEvent = z
  .object({
    chat: z.string(),
    items: z
      .array(
        z.object({
          item: z.string(),
          rarity: z.string().describe('Empty where the picker does not tell it'),
          tags: z.array(z.string()).nullable().describe('None where the picker does not tell them'),
        })
      )
      .describe(
        'The items it names that this message had not told so yet, its cut names left out; every one of its page where that page, nothing selected, was not told yet under its filter'
      ),
    page: z
      .object({
        number: z.number(),
        of: z.number().describe('How many pages there are'),
        filter: z.string().describe('Its filter, as written (`Nessuno`: none)'),
        selected: z.number().describe('How many items are selected'),
        cut: z
          .array(z.string())
          .describe('The names its buttons cut, as far as they show them, without the dots'),
      })
      .optional()
      .describe(
        'Which page of the picker it is, 1 of 1 where it has one alone; absent where not told (an export has no buttons)'
      ),
    message: z.string().nullable().describe("The picker's message id in its chat, if known"),
    edited: z.literal(true).optional().describe('A page its buttons turned, or an item pressed'),
    sent: sentField,
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "Items /generaricetta's ingredient picker names: the game's, whoever asked, owned by no one for it"
  );

const playerTurnEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    command: z.string().describe('The turn command it answered (/avventura, /lore, /l)'),
    outcome: z
      .looseObject({ kind: z.string(), bot: z.string() })
      .describe("The turn as the parser reads it (src/replies.ts's Outcome), or a 'too soon'"),
    message: z
      .string()
      .describe(
        "The player's turn command's message id in its chat (what the bot replied to): a supergroup's ids are every member's"
      ),
    answer: z.string().nullable().describe("The bot's answer's message id, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A player's turn, as @LoreGameBot answered it: any player's the account reads");
const playerAccumuloEvent = accumuloEvent
  .extend({ ...named, owner: z.boolean().describe('The player is the owner of the account') })
  .describe("How @LoreGameBot answered a player's /accumulo: any player's the account reads");
const flowEvent = z
  .object({
    chat: z.string().describe('The chat of the message that opened or closed it'),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    open: z.boolean().describe('Opened (or reopened), or closed'),
    flow: z
      .enum(FLOW_KINDS)
      .nullable()
      .describe('Its command: /generaoggetto … /generaricetta; none if not known'),
    step: z
      .enum([
        'prompt',
        'picker',
        'retry',
        'progress',
        'confirmation',
        'refusal',
        'cancel',
        'outcome',
      ])
      .nullable()
      .describe(
        "The bot's step that opened or closed it; none for an answer to a command that is no step"
      ),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "A player's /genera… flow opened or closed (#27): while open, the bot takes their messages as its input"
  );
const flowRefusedEvent = z
  .object({
    chat: z.string(),
    ...named,
    owner: z.boolean().describe('The player is the owner of the account'),
    flow: z
      .enum(FLOW_KINDS)
      .nullable()
      .describe('Its command: /generaoggetto … /generaricetta; none if not known'),
    step: z
      .enum(['refusal', 'retry', 'unread'])
      .describe(
        'It ends the flow (refusal), keeps it open (retry), or is an answer in the flow in no format known (unread)'
      ),
    text: z.string().describe("The bot's message, whole"),
    shown: z
      .string()
      .optional()
      .describe(
        "One no template reads, of a player known: its text without what they typed, a story's cut where the bot recites it"
      ),
    among: z
      .array(z.object({ player: playerRefSchema.nullable(), owner: z.boolean() }))
      .optional()
      .describe(
        'Whose it could be, not sure, for one replying to nothing that several flows could be refused by, or in no format known: each player, `player` then none, and `owner` false; absent where whose it is is known'
      ),
    reason: z.enum(REFUSAL_REASONS).describe('Why (src/refusals.ts)'),
    command: z.boolean().describe("It answers the player's /genera… itself"),
    cost: z
      .number()
      .nullable()
      .describe('The coins their confirmation said it costs; none if it comes after none'),
    coins: z.number().optional().describe('The coins it asks for, at least'),
    level: z.number().optional().describe('The level it asks for, at least'),
    min: z.number().optional().describe("A text's length: more characters than this"),
    max: z.number().optional().describe("A text's length: fewer characters than this"),
    mb: z.number().optional().describe('The largest file it takes, in MB'),
    place: z.string().optional().describe('The only place a season is made from, by its code'),
    query: z.string().optional().describe('The name typed that many items match'),
    items: z
      .array(z.object({ item: z.string(), rarity: z.string() }))
      .optional()
      .describe('The items that match it, as listed'),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe("A step of a player's /genera… flow refused: why, and the amounts it names");
const resetEvent = z
  .object({
    chat: z.string(),
    message: z.string().nullable().describe("The bot's message's id in its chat, if known"),
    playback: z.literal(true).optional().describe('Read from history, not news: act on none'),
  })
  .describe(
    "A reset of the game, as @LoreGameBot tells it done ('Reset completato!'): the season starts again"
  );

/**
 * What the bot's answer to the owner's `/accumulo` tells a node that sent it (D98), as the parser's
 * own watch pairs it, in private or in the group, where the bot replies to no command (the shell's
 * parser pairs it with the same send, D248, its `loregame.answer` declared too): a use is the `ok`,
 * the rest are refusals. They hold nothing back (D142): the turns' rest it ends is
 * `loregame-state`'s.
 */
const ACCUMULO_ANSWERS = (
  [
    ['used', 'ok', 'used'],
    ['idle', 'refused', 'idle'],
    ['short', 'refused', 'not_ready'],
    ['locked', 'refused', 'locked'],
  ] as const
).map(([result, status, reason]) => ({
  event: ACCUMULO_EVENT,
  commands: formsOf(ACCUMULO_COMMANDS),
  when: { result },
  status,
  reason,
}));

/**
 * What the bot's answer to the owner's `/allenati` tells a node that sent it (D98), paired by the
 * parser's own watch, as the accumulo's: a training is the `ok`, "too soon" a refusal.
 */
const TRAINING_ANSWERS = (
  [
    ['trained', 'ok', 'trained'],
    ['soon', 'refused', 'cooldown'],
  ] as const
).map(([result, status, reason]) => ({
  event: TRAINING_EVENT,
  commands: formsOf(TRAINING_COMMANDS),
  when: { result, owner: true },
  status,
  reason,
}));

/** The parser, with the bans, the accumulo and the training it watches for, beside the turns. */
export const loregamePlugin: Plugin = {
  manifest: {
    ...parser.manifest,
    events: {
      ...parser.manifest.events,
      [BAN_EVENT]: banEvent,
      [UNBAN_EVENT]: unbanEvent,
      [ACCUMULO_EVENT]: accumuloEvent,
      [HEALTH_EVENT]: healthEvent,
      [TRAINING_EVENT]: trainingEvent,
      [LEVEL_UP_EVENT]: levelUpEvent,
      [PROFILE_EVENT]: profileEvent,
      [SKILLS_EVENT]: skillsEvent,
      [EQUIPMENT_EVENT]: equipmentEvent,
      [INVENTORY_EVENT]: inventoryEvent,
      [TRAVEL_EVENT]: travelEvent,
      [GIFT_EVENT]: giftEvent,
      [RENAMED_EVENT]: renamedEvent,
      [NEUTRAL_EVENT]: neutralEvent,
      [REQUIREMENTS_EVENT]: requirementsEvent,
      [PLAYER_TURN_EVENT]: playerTurnEvent,
      [PLAYER_ACCUMULO_EVENT]: playerAccumuloEvent,
      [MARKET_EVENT]: marketEvent,
      [INVESTMENTS_EVENT]: investmentsEvent,
      [INVEST_EVENT]: investEvent,
      [CASHOUT_EVENT]: cashoutEvent,
      [COMPANY_EVENT]: companyEvent,
      [SHOP_EVENT]: shopEvent,
      [PURCHASE_EVENT]: purchaseEvent,
      [GENERATED_EVENT]: generatedEvent,
      [CONTENT_EVENT]: contentEvent,
      [USED_EVENT]: usedEvent,
      [USE_PICTURE_EVENT]: usePictureEvent,
      [RECIPES_EVENT]: recipesEvent,
      [RECIPE_EVENT]: recipeEvent,
      [RECIPE_MADE_EVENT]: recipeMadeEvent,
      [INGREDIENTS_EVENT]: ingredientsEvent,
      [RESET_EVENT]: resetEvent,
      [FLOW_EVENT]: flowEvent,
      [FLOW_REFUSED_EVENT]: flowRefusedEvent,
    },
    // The ban comes first: any other outcome of a turn is an `ok`.
    answers: [
      {
        event: `${LOREGAME_PARSER}.turn`,
        commands: formsOf(TURN_COMMANDS[LOREGAMEBOT]),
        when: { 'outcome.kind': 'banned' },
        status: 'refused',
        reason: 'banned',
      },
      ...(parser.manifest.answers ?? []),
      ...ACCUMULO_ANSWERS,
      ...TRAINING_ANSWERS,
    ],
  },
  create: async (ctx) => {
    /**
     * A person's key in the parser's own stores and watches (game-bots 0.67.1): their stable id,
     * the message's sender's or the people directory's for their username, whenever it is known;
     * else their username alone, swapped for the id once known (`linked`).
     */
    const keyOf = (username: string, id: string | undefined): string =>
      id ?? (username === '' ? '' : (chat.person?.(username)?.id ?? username));
    /** The owner's key: the account's id once known, else its username, else the shell's name. */
    const ownerKey = (): string => chat.selfId() ?? BanWatch.owner(chat.self());
    const keptFlows = ctx.store.read<{ flows?: unknown }>(FLOWS_DOC)?.flows;
    const flows = new FlowWatch(
      LOREGAMEBOT,
      Array.isArray(keptFlows) ? (keptFlows as Flow[]) : [],
      keyOf
    );
    /**
     * A command the owner sends while their generator flow waits for input (#27): the bot takes it
     * as the flow's input, so it is no turn. Asked before the flows hear it (a message of the
     * owner's never moves a flow).
     */
    const flowInput = (m: Inbound): boolean =>
      m.own === true && m.text.trim().startsWith('/') && flows.waitsForInput();
    const chat = ctx.connector('chat');
    const asked = new AccumuloWatch(LOREGAMEBOT);
    const trained = new TrainingWatch(LOREGAMEBOT);
    /**
     * The owner's commands the accumulo's and the training's watches paired the bot's messages
     * with, by the message's chat, time and text, the latest kept: the shell's parser pairs each
     * message with the same send (`loregamePairing`, D248), so that the owner's answer in the group,
     * a message of the bot's own, is `loregame.answer` too, as in private.
     */
    const pairedTo = new Map<string, PairedCommand>();
    const pairedKey = (chat: string, time: number, text: string): string =>
      `${chat}\n${String(time)}\n${text}`;
    const paired = (command: string, h: Heard, a: { owner: boolean; asked?: number }): void => {
      if (!a.owner || a.asked === undefined) return;
      const key = pairedKey(h.chat, h.time, h.text);
      pairedTo.delete(key);
      pairedTo.set(key, { command, t: a.asked });
      if (pairedTo.size > KEPT_PAIRED) pairedTo.delete(pairedTo.keys().next().value as string);
    };
    /**
     * What the accumulo's and the training's watches make of a message (any player's command
     * waits; the bot's answer is paired, as it comes or, its command heard after it, late, #16),
     * each pairing of the owner's kept; and, for the log, the owner's commands that waited before.
     */
    const hearAnswers = (m: Inbound) => {
      const input = flowInput(m);
      const self = chat.self();
      const bots = m.own !== true && m.senderUsername?.toLowerCase() === LOREGAMEBOT.toLowerCase();
      const waiting = bots ? [...asked.ownerWaiting(m.chat), ...trained.ownerWaiting(m.chat)] : [];
      const accumulo = asked.answer(m, self, input);
      if (accumulo !== undefined) paired(ACCUMULO, m, accumulo);
      const lateAccumulo = asked.takeLate();
      const training = trained.answer(m, self, input);
      if (training !== undefined) paired(TRAINING, m, training);
      const lateTraining = trained.takeLate();
      tookLate(lateAccumulo, lateTraining);
      return { waiting, accumulo, lateAccumulo, training, lateTraining };
    };
    /** The owner's answers the watches paired late (#16), each pairing kept. */
    const tookLate = (
      accumulo: readonly LateAnswer<AccumuloReply>[],
      training: readonly LateAnswer<TrainingReply>[]
    ): void => {
      for (const late of accumulo) paired(ACCUMULO, late.message, late.answer);
      for (const late of training) paired(TRAINING, late.message, late.answer);
    };
    /** What the watches made of each message, until the plugin's own handler takes it. */
    const heard = new WeakMap<Inbound, ReturnType<typeof hearAnswers>>();
    // The shell's parser never hears a command taken as a flow's input: it publishes no
    // `loregame.sent`, so the readiness never counts it, and no answer of the bot's pairs with it.
    const instance = await parserWith(
      loregamePairing((chat, m) => pairedTo.get(pairedKey(chat, m.time, m.text)))
    ).create({
      ...ctx,
      connector: (port) =>
        port === 'chat'
          ? {
              ...chat,
              onMessage: (h) =>
                chat.onMessage((m) => {
                  // The watches hear it before the shell's parser, which pairs the bot's answer
                  // as they did (D248).
                  heard.set(m, hearAnswers(m));
                  if (!flowInput(m)) h(m);
                }),
            }
          : ctx.connector(port),
    });
    /**
     * The stable id of the person a username names (D167): the account's own for the owner, else
     * whoever the account's people directory knows by it; none for a name it never saw.
     */
    const idOf = (name: string, owner: unknown): string | null => {
      const self = chat.self();
      const mine =
        owner === true || (self !== undefined && name.toLowerCase() === self.toLowerCase());
      if (mine) return chat.selfId() ?? null;
      return name === '' ? null : (chat.person?.(name)?.id ?? null);
    };
    /**
     * The reference to the person a username names (src/player-ref.ts): their id if known, else
     * the username alone; none for no name and no id (the owner, while the account knows neither).
     */
    const refOf = (name: string, owner: unknown): PlayerRef | null => {
      // A key the parser keeps a person by is their id already.
      if (isId(name)) return { id: name };
      const id = idOf(name, owner);
      if (id !== null) return { id };
      return name === '' ? null : { username: name };
    };
    /**
     * An event's payload with each person it names by username named by reference instead
     * (game-bots 0.67.0): a player, a gift's receiver, a company's leader and members.
     */
    const withRefs = (p: Record<string, unknown>): Record<string, unknown> => {
      const { player, to, leader, members } = p;
      return {
        ...p,
        ...(typeof player === 'string' ? { player: refOf(player, p['owner']) } : {}),
        ...(typeof to === 'string' ? { to: refOf(to, p['toOwner']) } : {}),
        ...(typeof leader === 'string' ? { leader: refOf(leader, false) } : {}),
        ...(Array.isArray(members)
          ? {
              members: (members as { player: string }[]).map((m) => ({
                ...m,
                player: refOf(m.player, false),
              })),
            }
          : {}),
        ...(Array.isArray(p['among'])
          ? {
              among: (p['among'] as { player: string; owner: boolean }[]).map((x) => ({
                ...x,
                player: refOf(x.player, x.owner),
              })),
            }
          : {}),
      };
    };
    /** Publishes an event, each person it names by reference (`withRefs`). */
    const publish = (type: string, payload: Record<string, unknown>, t?: number): void =>
      ctx.bus.publish(type, withRefs(payload), t);
    // A known person under a new username: what the state keeps of them follows (D167).
    chat.onRename?.((r) =>
      ctx.bus.publish(
        RENAMED_EVENT,
        { playerId: r.id, playerName: r.to ?? null, previousName: r.from ?? null },
        r.time
      )
    );
    const watch = new BanWatch(
      LOREGAMEBOT,
      ctx.store.read<{ bans: [string, number][] }>(BANS_DOC)?.bans,
      keyOf
    );
    /**
     * The usernames the bans and the flows are kept by alone, swapped for the id once known
     * (game-bots 0.67.1): `pairs`' (a sender's id and username, the account's), and with `all`,
     * each the people directory now knows the id of. The stores kept again if anything moved.
     */
    const linked = (
      pairs: readonly (readonly [string | undefined, string | undefined])[],
      all: boolean
    ) => {
      const known = [...pairs];
      if (all)
        for (const u of new Set([...watch.usernames(), ...flows.usernames()]))
          known.push([chat.person?.(u)?.id, u]);
      let bans = false;
      let kept = false;
      for (const [id, username] of known) {
        if (id === undefined || username === undefined || username === '') continue;
        bans = watch.link(id, username) || bans;
        kept = flows.link(id, username) || kept;
      }
      if (bans) ctx.store.write(BANS_DOC, { bans: watch.entries() });
      if (kept) ctx.store.write(FLOWS_DOC, { flows: flows.kept() });
    };
    /** The account's own id, and the usernames it was kept by before it was known. */
    const ownPairs = (): [string | undefined, string | undefined][] => {
      const id = chat.selfId();
      return id === undefined
        ? []
        : [
            [id, chat.self()],
            [id, ME],
          ];
    };
    // At its start, what the directory knows already; at the first message, what it knows then.
    linked(ownPairs(), true);
    let first = true;
    const players = new PlayerWatch(LOREGAMEBOT);
    // The bot's answers to `/usa` that reply to nothing (#37): each paired with its command.
    const uses = new UseWatch(LOREGAMEBOT);
    // The bot's health (§5.16): fed what is heard live and the sends, ticked while a silence may
    // move it, kept across a restart, each change published.
    const health = new HealthWatch(
      LOREGAMEBOT,
      ctx.store.read<HealthKept>(HEALTH_DOC),
      ctx.clock.now()
    );
    let tick: ReturnType<typeof ctx.clock.setTimeout> | undefined;
    const changed = (h: Health | undefined): void => {
      if (h !== undefined) {
        ctx.store.write(HEALTH_DOC, health.kept());
        ctx.log.info(`the bot is ${h.state}: ${h.reason}`);
        const { since, ...rest } = h;
        publish(HEALTH_EVENT, rest, since);
      }
      ctx.clock.clearTimeout(tick);
      tick = undefined;
      const due = health.due();
      if (due === undefined) return;
      tick = ctx.clock.setTimeout(
        () => changed(health.tick(ctx.clock.now())),
        due - ctx.clock.now()
      );
    };
    /** Whose each inventory listing is, by its message, as its first page named them: their key. */
    const listings = new Map<string, { player: string; owner: boolean }>();
    /**
     * An inventory listing (`/zaino`, `/i`), a page of it, or a page its buttons turned (an edit,
     * D144): published for its player, as its first page names them, or as the first page of the same
     * message did, or as the command it replies to tells; with its page, as its buttons say (D145).
     */
    const listed = (m: Inbound, self: string | undefined): void => {
      const listing = parseInventory(m.text);
      if (listing === undefined) return;
      const key = `${m.chat}\n${m.id ?? ''}`;
      /** The listing's player by their key (the owner's, theirs), from the username it names. */
      const whoOf = (name: string): { player: string; owner: boolean } => {
        const owner = self !== undefined && name.toLowerCase() === self.toLowerCase();
        return { player: owner ? ownerKey() : keyOf(name, undefined), owner };
      };
      const told = listing.player ?? undefined;
      const named =
        told ??
        (listings.has(key)
          ? undefined
          : (answerTo(m, INVENTORY_COMMAND, self) ?? answerTo(m, INVENTORY_ALIAS, self))?.player);
      const whose =
        told !== undefined
          ? whoOf(told)
          : (listings.get(key) ?? (named === undefined || named === '' ? undefined : whoOf(named)));
      if (whose === undefined || whose.player === '') return;
      if (m.id !== undefined) {
        listings.delete(key);
        listings.set(key, whose);
        if (listings.size > KEPT_LISTINGS) listings.delete(listings.keys().next().value as string);
      }
      publish(
        INVENTORY_EVENT,
        {
          chat: m.chat,
          player: whose.player,
          owner: whose.owner,
          filter: listing.filter,
          items: listing.items,
          cut: listing.cut,
          page: pageOf(m.buttons),
          message: m.id ?? null,
          ...(m.edited === undefined ? {} : { edited: true as const }),
          ...sentOf(m),
          ...(m.playback ? { playback: true as const } : {}),
        },
        m.edited ?? m.time
      );
    };
    /**
     * Whose answer `m` is when it is the bot's to a command `word` (the skills menu, an answer to
     * /equipaggia): the player's whose message it replies to, if that message was the command; in
     * private, the owner's. None for one replying to anything else.
     */
    const answerTo = (
      m: Inbound,
      word: string,
      self: string | undefined
    ): { player: string; owner: boolean } | undefined => {
      const w = m.replyTo === undefined ? undefined : players.whose(m.chat, m.replyTo, self);
      if (w !== undefined)
        return w.word === word ? { player: w.player, owner: w.owner } : undefined;
      return isPrivate(m) ? { player: self ?? '', owner: true } : undefined;
    };
    /**
     * A player's `/usa` the bot answered with a picture, in reply to it (#33): an item made usable,
     * which the answer does not name (the player's typed text does); published at each version, an
     * edit at its time. A text whose link preview shows a picture (#36) is one too, with its URL,
     * pending if Telegram had not built it yet; the bot gives it as a message of its own, not a
     * reply (#37), which the uses' watch pairs with its `/usa` (`src/uses.ts`), its edits too. An
     * answer of another kind (an audio, a text without one, a script's output) is none.
     */
    const usePicture = (
      m: Heard & Partial<Pick<Inbound, 'document' | 'edited'>>,
      self: string | undefined
    ): void => {
      const preview = previewPictureOf(m);
      const media = pictureKindOf(m) ?? (preview === null ? null : 'preview');
      if (media === null || m.id === undefined) return;
      const command = m.replyTo ?? uses.paired(m.chat, m.id)?.command;
      if (command === undefined) return;
      const to = players.whose(m.chat, command, self);
      if (to?.word !== USE_COMMAND || (to.player === '' && !to.owner)) return;
      publish(
        USE_PICTURE_EVENT,
        {
          chat: m.chat,
          player: to.player,
          owner: to.owner,
          typed: to.args ?? '',
          command,
          answer: m.id,
          media,
          ...(media !== 'preview' || preview === null
            ? {}
            : { url: preview.url, ...(preview.pending ? { pending: true as const } : {}) }),
          ...(m.edited === undefined ? {} : { edited: true as const }),
          ...(m.playback ? { playback: true as const } : {}),
        },
        m.edited ?? m.time
      );
    };
    const pickers = new PickerWatch();
    /**
     * The ingredient picker's items (§5.14), those its message had not told yet; all of a page a
     * complete look at it needs (§6.11), the first time it is shown.
     */
    const picker = (m: Inbound): void => {
      const all = parsePicker(m.text, m.buttons) ?? [];
      const page = parsePickerPage(m.text, m.buttons);
      const fresh = pickers.fresh(m.chat, m.id, all);
      const turned = pickers.turned(m.chat, m.id, page, all);
      if (fresh.length === 0 && !turned) return;
      const items = turned ? all : fresh;
      publish(
        INGREDIENTS_EVENT,
        {
          chat: m.chat,
          items,
          ...(page === undefined ? {} : { page }),
          message: m.id ?? null,
          ...(m.edited === undefined ? {} : { edited: true as const }),
          ...sentOf(m),
          ...(m.playback ? { playback: true as const } : {}),
        },
        m.edited ?? m.time
      );
    };
    const purchases = new PurchaseWatch();
    // The messages an answer of the bot's may still be to, heard before a restart.
    const recalled = ctx.store.read<{ said?: unknown; steps?: unknown }>(SAID_DOC);
    let saidKept = Array.isArray(recalled?.said) ? (recalled.said as KeptSaid[]) : [];
    let stepsKept = Array.isArray(recalled?.steps) ? (recalled.steps as UtilityStep[]) : [];
    flows.recall(saidKept, stepsKept);
    for (const s of saidKept)
      players.recall(s, s.kind === undefined ? undefined : FLOW_COMMANDS[s.kind]);
    /** Those messages now, kept once they changed. */
    const keepSaid = (t: number): void => {
      const now = flows.keptSaid(t);
      const steps = flows.keptSteps(now, t);
      const key = (all: KeptSaid[]) =>
        all.map((s) => `${s.key} ${s.chat}/${s.id} ${String(s.waits)}`).join();
      const keyOfSteps = (all: UtilityStep[]) => all.map((s) => `${s.chat}/${s.id}`).join();
      if (key(now) === key(saidKept) && keyOfSteps(steps) === keyOfSteps(stepsKept)) return;
      saidKept = now;
      stepsKept = steps;
      ctx.store.write(SAID_DOC, { said: now, steps });
    };
    const waited = ctx.store.read<{ generations?: unknown; recipes?: unknown; held?: unknown }>(
      WAITING_DOC
    );
    const listOf = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
    const generations = new GenerationWatch(listOf<Waiting>(waited?.generations));
    /** The recipes being created (#24): each preview, its edits, until its outcome. */
    const recipesMade = new RecipeWatch(listOf<WaitingPreview>(waited?.recipes));
    /** The outcomes held for what is heard late, the earliest first. */
    let held = listOf<Outcome>(waited?.held);
    /** What waits for its outcome, and the outcomes held, kept once changed. */
    const keepWaiting = (): void =>
      ctx.store.write(WAITING_DOC, {
        generations: generations.kept(),
        recipes: recipesMade.kept(),
        ...(held.length === 0 ? {} : { held }),
      });
    /** A recipe's preview, its latest version kept: whether `m` is one. */
    const previewed = (m: Inbound): boolean => {
      const is = recipesMade.preview(m, m.edited ?? m.time);
      if (is) keepWaiting();
      return is;
    };
    /**
     * Whose an outcome no confirmation read tells is: its claim's, in private the owner's, else no
     * one's known; and the confirmation it answers, if it is the claim's unread one for sure.
     */
    const claimedBy = (m: Outcome, claim: Claim | undefined) => {
      const { player = '', owner = false } =
        claim ?? (isPrivate(m) ? { player: chat.self() ?? '', owner: true } : {});
      const sure = claim !== undefined && claim.by !== 'only' && claim.unread?.reply === true;
      return { player, owner, confirmation: sure ? (claim.unread?.message ?? null) : null };
    };
    /** Whether a claim need not wait for a confirmation heard late: one that proves itself. */
    const proves = (claim: Claim | undefined): boolean =>
      claim !== undefined && claim.by !== 'only' && claim.unread?.reply === true;
    /** The flow an outcome is of, over: its claim's, or the one its confirmation's command began. */
    const flowOver = (m: Outcome, of: Claim | string | null | undefined): void => {
      if (of == null) return;
      const did = flows.over(of, { chat: m.chat, id: m.id, t: m.time });
      if (did.changed === true) ctx.store.write(FLOWS_DOC, { flows: flows.kept() });
      flowOf(m, did);
    };
    /** A recipe created (#24): its preview's author, by the name it gives them, else `claim`'s. */
    const recipeCreated = (m: Outcome, claim: Claim | undefined): void => {
      const r = recipesMade.created(m, m.time);
      if (r === undefined) {
        // No preview heard: what it takes and gives is not known.
        const c = parseRecipeCreated(m.text);
        if (c === undefined) return;
        const { player, owner, confirmation } = claimedBy(m, claim);
        flowOver(m, claim);
        publish(
          GENERATED_EVENT,
          {
            chat: m.chat,
            player,
            owner,
            kind: 'recipe',
            name: c.name,
            code: null,
            gained: null,
            reward: 0,
            cost: c.cost,
            removed: null,
            text: null,
            answer: m.id ?? null,
            confirmation,
            media: m.media?.kind ?? null,
            ...(m.playback ? { playback: true } : {}),
          },
          m.time
        );
        return;
      }
      keepWaiting();
      const self = chat.self();
      const owner = self !== undefined && r.player.toLowerCase() === self.toLowerCase();
      const { qty: _, ...gained } = r.made;
      publish(
        GENERATED_EVENT,
        {
          chat: m.chat,
          player: r.player,
          owner,
          kind: 'recipe',
          name: r.name,
          code: r.made.rarity,
          gained,
          used: r.used,
          reward: 0,
          cost: r.cost,
          removed: null,
          text: r.story,
          answer: m.id ?? null,
          confirmation: r.message,
          media: m.media?.kind ?? null,
          ...(m.playback ? { playback: true } : {}),
        },
        m.time
      );
    };
    /**
     * The items made usable just published, each with what it holds as last told: a message heard
     * late may tell otherwise (`retold`).
     */
    let told: { m: Outcome; confirmation: string; event: Record<string, unknown>; as: string }[] =
      [];
    const holdingFields = (h: Holding) => ({
      content: h.content,
      ...(h.sought === null ? {} : { sought: h.sought }),
    });
    /**
     * The outcome `m` published, of a generator (§5.13) or a recipe, with the confirmation it
     * answers; false, and nothing published, while something of it is not heard yet, unless `last`:
     * its confirmation (or one of its words), its player, or what the item made usable holds. One
     * whose confirmation no template read is its flow's (`claim`, src/claims.ts).
     */
    const settled = (m: Outcome, last: boolean): boolean => {
      const at = { chat: m.chat, id: m.id, t: m.time };
      const recipe = parseRecipeCreated(m.text);
      if (recipe !== undefined) {
        const claim = recipesMade.waits(m, m.time)
          ? undefined
          : flows.claim(at, { kind: 'recipe', name: recipe.name })?.one;
        if (!last && !recipesMade.waits(m, m.time) && !proves(claim)) return false;
        recipeCreated(m, claim);
        return true;
      }
      const heardOf = generations.next(m, m.time);
      if (heardOf === undefined) return true;
      const { waiting: asked, made: its } = heardOf;
      // Its player, their command heard after its confirmation.
      const late =
        asked?.player === '' && !asked.owner && asked.command != null
          ? flows.whoseIs(m.chat, asked.command, chat.self())
          : undefined;
      const theirs = late ?? asked;
      const known = theirs !== undefined && (theirs.owner || theirs.player !== '');
      const claims = flows.claim(at, its, known ? asked?.command : undefined);
      const same = (c: Claim): boolean =>
        theirs !== undefined &&
        (theirs.owner || c.owner
          ? theirs.owner === c.owner
          : keyOf(theirs.player, undefined) === keyOf(c.player, undefined));
      const whose = authorshipOf(heardOf, known, claims, same, m.time);
      const claim = whose.by === 'claim' ? whose.claim : undefined;
      // What its confirmation says is told, unless it is another's, or may be.
      const next =
        whose.by === 'confirmation' || (claim !== undefined && !known)
          ? heardOf
          : { made: its, sure: false };
      const w = next.waiting;
      const holding =
        w?.kind === 'utility' && w.message !== null
          ? flows.holding(m.chat, w.message, at)
          : undefined;
      const sureOf = known && whose.by === 'confirmation' && next.sure;
      if (!last && ((!sureOf && !proves(claim)) || (holding?.sought ?? null) !== null))
        return false;
      if (w !== undefined && !next.sure)
        ctx.log.warn(
          `the outcome #${m.id ?? '?'} in ${m.chat} is paired with the only confirmation waiting, #${w.message ?? '?'}, of other words`
        );
      const made = generations.take(next);
      const none = made.player === '' && !made.owner && late === undefined;
      const by = claimedBy(m, claim);
      const { player, owner } = none ? by : (late ?? made);
      flowOver(m, claim ?? w?.command);
      const utility = {
        ...(holding === undefined ? { content: made.content } : holdingFields(holding)),
      };
      publish(
        GENERATED_EVENT,
        {
          chat: m.chat,
          player,
          owner,
          kind: made.kind,
          name: made.name,
          code: made.code,
          gained: made.gained,
          reward: made.reward,
          cost: made.cost,
          removed: made.removed,
          text: made.text,
          answer: m.id ?? null,
          confirmation: made.confirmation ?? (none ? by.confirmation : null),
          media: m.media?.kind ?? null,
          ...(made.kind === 'utility' ? { what: made.what, ...utility } : {}),
          ...made.extra,
          ...(m.playback ? { playback: true as const } : {}),
        },
        m.time
      );
      if (holding !== undefined && made.confirmation !== null) {
        flows.made(made.confirmation, at);
        const { kind, name, what } = made;
        const event = { chat: m.chat, player, owner, kind, name, what, answer: m.id ?? null };
        told.push({
          m,
          confirmation: made.confirmation,
          event,
          as: JSON.stringify(holdingFields(holding)),
        });
      }
      return true;
    };
    /** The outcomes held that may now be told; every one of them, with `last`. */
    const release = (last = false): void => {
      const now = held;
      if (now.length === 0) return;
      held = now.filter((m) => !settled(m, last));
      if (held.length !== now.length) keepWaiting();
    };
    /** What an item just made usable holds, told anew by the message heard at `t`. */
    const retold = (t: number): void => {
      told = told.filter((x) => t - x.m.time <= LATE_CONTENT_MS);
      for (const x of told) {
        const at = { chat: x.m.chat, id: x.m.id, t: x.m.time };
        const holding = flows.holding(x.m.chat, x.confirmation, at);
        if (holding === undefined) continue;
        const fields = holdingFields(holding);
        const as = JSON.stringify(fields);
        if (as === x.as) continue;
        x.as = as;
        publish(
          CONTENT_EVENT,
          { ...x.event, ...fields, ...(x.m.playback ? { playback: true as const } : {}) },
          x.m.time
        );
      }
    };
    const holds = new Set<TimerHandle>();
    /** Gives the outcomes held now a moment more, then tells them as they are. */
    const holdOn = (these: readonly Outcome[]): void => {
      const timer = ctx.clock.setTimeout(() => {
        holds.delete(timer);
        const now = held.filter((m) => these.includes(m));
        held = held.filter((m) => !these.includes(m));
        for (const m of now) settled(m, true);
        if (now.length > 0) keepWaiting();
      }, HOLD_MS);
      holds.add(timer);
    };
    if (held.length > 0) holdOn(held);
    /** A message of the bot's: told if an outcome, or held for what is not heard yet. */
    const outcome = (m: Inbound): void => {
      if (parseGenerated(m.text) === undefined && parseRecipeCreated(m.text) === undefined) return;
      if (settled(m, m.playback)) return keepWaiting();
      const { chat: where, id, time, text, media, playback } = m;
      const inPrivate = m.private;
      const o: Outcome = {
        chat: where,
        time,
        text,
        playback,
        ...(inPrivate === undefined ? {} : { private: inPrivate }),
        ...(id === undefined ? {} : { id }),
        ...(media === undefined ? {} : { media }),
      };
      held = [...held, o].sort((a, b) =>
        compare({ chat: a.chat, id: a.id, t: a.time }, { chat: b.chat, id: b.id, t: b.time })
      );
      keepWaiting();
      holdOn([o]);
    };
    /** What a player's flow did at the bot's message `m` (§5.13, #27): opened, closed, refused. */
    const flowOf = (m: Heard & { playback?: boolean }, flow: FlowHeard): void => {
      const old = m.playback === true ? { playback: true as const } : {};
      if (flow.news !== undefined)
        publish(FLOW_EVENT, { chat: m.chat, ...flow.news, message: m.id ?? null, ...old }, m.time);
      // One several players' flows could be of; or in no format known, replying to nothing: whose
      // it is, and that it is a refusal at all, are not sure.
      const unread =
        flow.mayBe !== undefined && m.text.trim() !== '' && !isKnownFormat(m)
          ? { ...refusalOf(m.text), step: 'unread', text: m.text, command: false, cost: null }
          : undefined;
      const refused = flow.among === undefined ? unread : flow.refused;
      if (refused !== undefined && (flow.among ?? flow.mayBe) !== undefined)
        publish(
          FLOW_REFUSED_EVENT,
          {
            chat: m.chat,
            player: null,
            owner: false,
            flow: flow.step?.flow ?? null,
            ...refused,
            among: flow.among ?? flow.mayBe,
            message: m.id ?? null,
            ...old,
          },
          m.time
        );
      if (flow.refused !== undefined && flow.of !== undefined) {
        const { how: _, ...of } = flow.of;
        if (of.owner || of.player !== '')
          publish(
            FLOW_REFUSED_EVENT,
            { chat: m.chat, ...of, ...flow.refused, message: m.id ?? null, ...old },
            m.time
          );
      }
    };
    /**
     * A shop listing (§5.12), published for the player it names, at `t`; and the purchase its edit
     * back from a confirmation tells, the item `✅`.
     */
    const shop = (m: Inbound, self: string | undefined, t: number): void => {
      const bought = purchases.hear(m);
      if (bought !== undefined)
        publish(
          PURCHASE_EVENT,
          {
            chat: m.chat,
            ...bought,
            owner: self !== undefined && bought.player.toLowerCase() === self.toLowerCase(),
            qty: 1,
            message: m.id ?? null,
            ...sentOf(m),
            ...(m.playback ? { playback: true as const } : {}),
          },
          t
        );
      const listing: ShopListing | undefined = parseShop(m.text);
      if (listing === undefined) return;
      publish(
        SHOP_EVENT,
        {
          chat: m.chat,
          ...listing,
          owner: self !== undefined && listing.player.toLowerCase() === self.toLowerCase(),
          message: m.id ?? null,
          ...(m.edited === undefined ? {} : { edited: true as const }),
          ...sentOf(m),
          ...(m.playback ? { playback: true as const } : {}),
        },
        t
      );
    };
    const gifts = new GiftWatch(LOREGAMEBOT);
    const marketAsked = new MarketWatch(LOREGAMEBOT, MARKET_COMMANDS, ['market']);
    const invests = new MarketWatch(LOREGAMEBOT, INVEST_COMMANDS, ['invest']);
    const cashouts = new MarketWatch(LOREGAMEBOT, CASHOUT_COMMANDS, ['cashout', 'cashout-all']);
    const forced = new ForcedWatch(LOREGAMEBOT);
    /** The playback mark of the message an event is read from: history, not news. */
    const oldOf = (h: Heard) => (h.playback === true ? { playback: true as const } : {});
    /** Whose a market answer is, if a player's. */
    const who = (a: { player: string; owner: boolean } | undefined) =>
      a === undefined || a.player === '' ? undefined : { player: a.player, owner: a.owner };
    /**
     * A player's market answer, `h` the bot's message: their investments listed, an investment, a
     * withdrawal, paired with their command (`a`), as it came or late (#16).
     */
    const marketOf = (h: Heard, r: MarketReply, a: PlayerAnswer<MarketReply> | undefined): void => {
      const of = who(a);
      if (of === undefined) return;
      if (r.kind === 'market') {
        if (r.positions !== null)
          publish(
            INVESTMENTS_EVENT,
            {
              chat: h.chat,
              ...of,
              positions: r.positions,
              total: r.total,
              ...lateOf(a),
              ...oldOf(h),
            },
            h.time
          );
        return;
      }
      if (r.kind === 'invest') {
        const { kind: _, ...made } = r;
        publish(INVEST_EVENT, { chat: h.chat, ...of, ...made, ...lateOf(a), ...oldOf(h) }, h.time);
        return;
      }
      if (r.kind === 'cashout' || r.kind === 'cashout-all') {
        const positions =
          r.kind === 'cashout'
            ? [{ company: r.company, amount: r.amount, cashed: r.cashed, left: r.left }]
            : r.positions.map((p) => ({
                company: p.company,
                amount: p.invested,
                cashed: p.cashed,
                left: null,
              }));
        publish(
          CASHOUT_EVENT,
          {
            chat: h.chat,
            ...of,
            all: r.kind === 'cashout-all',
            positions,
            ...lateOf(a),
            ...oldOf(h),
          },
          h.time
        );
      }
    };
    /**
     * A player's answer to `/accumulo`, `h` the bot's message, as it came or late (#16): any
     * player's; the owner's also as `loregame.accumulo`, which `loregame-state` reduces into the
     * owner's readiness, in any chat (D141): a use ends the turns' rest there, and nowhere else
     * (D142).
     */
    const accumuloOf = (h: Heard, any: PlayerAnswer<AccumuloReply>): void => {
      if (any.player !== '')
        publish(
          PLAYER_ACCUMULO_EVENT,
          {
            chat: h.chat,
            player: any.player,
            owner: any.owner,
            ...any.reply,
            ...lateOf(any),
            ...oldOf(h),
          },
          h.time
        );
      if (any.owner)
        publish(
          ACCUMULO_EVENT,
          { chat: h.chat, ...any.reply, ...lateOf(any), ...oldOf(h) },
          h.time
        );
    };
    /** A player's training, `h` the bot's message, as it came or late (#16). */
    const trainingOf = (h: Heard, t: PlayerAnswer<TrainingReply>): void => {
      const { player, owner, reply } = t;
      publish(
        TRAINING_EVENT,
        { chat: h.chat, player, owner, ...reply, ...lateOf(t), ...oldOf(h) },
        h.time
      );
    };
    /** A gift, `h` the bot's message it was read from, as it came or late (#16). */
    const giftOf = (h: Heard, gift: PlayerGift): void => {
      const { player, owner, reply, toOwner } = gift;
      publish(
        GIFT_EVENT,
        {
          chat: h.chat,
          player,
          owner,
          ...reply,
          toOwner,
          answer: h.id ?? null,
          ...lateOf(gift),
          ...oldOf(h),
        },
        h.time
      );
    };
    /**
     * The market (§5.11): every message heard by each watch (a player's command waits; the bot's
     * answer is paired); the values quoted, anyone's; what is a player's, theirs, as it came or,
     * its command heard after it, late (#16). `input`: the owner's, a generator flow's input.
     */
    const market = (m: Inbound, self: string | undefined, input: boolean): void => {
      const listed = marketAsked.answer(m, self, input);
      const invested = invests.answer(m, self, input);
      const cashed = cashouts.answer(m, self, input);
      const force = forced.answer(m, self, input);
      for (const w of [marketAsked, invests, cashouts])
        for (const late of w.takeLate()) marketOf(late.message, late.answer.reply, late.answer);
      if (m.own === true || m.senderUsername?.toLowerCase() !== LOREGAMEBOT.toLowerCase()) return;
      const r = parseMarket(m.text);
      if (r === undefined) return;
      if (r.kind === 'update' || r.kind === 'market') {
        // Every company there is, none when none is quoted: one not quoted is gone.
        if (r.quotes.length > 0 || r.kind === 'market')
          publish(
            MARKET_EVENT,
            {
              chat: m.chat,
              via: r.kind === 'market' ? 'listing' : force === undefined ? 'update' : 'forced',
              quotes: r.quotes,
              ...oldOf(m),
            },
            m.time
          );
        if (r.kind === 'market') marketOf(m, r, listed);
        return;
      }
      if (r.kind === 'invest') return marketOf(m, r, invested);
      if (r.kind === 'cashout' || r.kind === 'cashout-all') return marketOf(m, r, cashed);
      const { kind: _, ...page } = r;
      publish(COMPANY_EVENT, { chat: m.chat, ...page, ...oldOf(m) }, m.time);
    };
    chat.onMessage((m) => {
      const old = m.playback ? { playback: true as const } : {};
      // A command of the owner's taken as their flow's input: the answers' watches wait on none.
      const input = flowInput(m);
      if (!m.playback) changed(health.hear(m));
      // What the accumulo's and the training's watches made of it, before the shell's parser read
      // it (D248). While an owner's /accumulo or /allenati waits for its answer, each message of the
      // bot's in that chat is logged (its id, a reply or not, never its text), with what the watch
      // made of it: an answer the parser does not pair shows whether it arrived at all.
      const answers = heard.get(m) ?? hearAnswers(m);
      heard.delete(m);
      const { waiting } = answers;
      const bots = m.own !== true && m.senderUsername?.toLowerCase() === LOREGAMEBOT.toLowerCase();
      // A sender's username swapped for their id wherever kept alone (game-bots 0.67.1).
      const pairs = ownPairs();
      if (m.own !== true && m.senderId !== undefined) pairs.push([m.senderId, m.senderUsername]);
      linked(pairs, first);
      first = false;
      const news = watch.hear(m, ownerKey());
      if (news !== undefined) {
        if (news.type === 'ban')
          publish(
            BAN_EVENT,
            { chat: m.chat, player: news.player, until: news.until, owner: news.owner, ...old },
            m.time
          );
        else
          publish(
            UNBAN_EVENT,
            { chat: m.chat, player: news.player, owner: news.owner, ...old },
            m.time
          );
        ctx.store.write(BANS_DOC, { bans: watch.entries() });
      }
      // Every player's generator flow (§5.13, #27): published when it opens or closes.
      const flow = flows.hear(m, ownerKey());
      if (flow.changed === true) ctx.store.write(FLOWS_DOC, { flows: flows.kept() });
      keepSaid(m.time);
      flowOf(m, flow);
      for (const late of flows.takeLate()) flowOf(late.m, late.heard);
      const self = chat.self();
      const turn = players.hear(m, self);
      if (turn !== undefined) publish(PLAYER_TURN_EVENT, { chat: m.chat, ...turn, ...old }, m.time);
      // A `/usa` waits, or the bot's answer of its own is paired with it (#37), after the players'
      // watch knows the command: `usePicture`, below, publishes it. One paired late (#16), now.
      uses.answer(m, self, input);
      for (const late of uses.takeLate()) usePicture(late.message, self);
      const any = answers.accumulo;
      if (any !== undefined) accumuloOf(m, any);
      for (const late of answers.lateAccumulo) accumuloOf(late.message, late.answer);
      const logHeard = (made: string): void =>
        ctx.log.info(
          `heard the bot's #${m.id ?? '?'} in ${m.chat} (${m.replyTo === undefined ? 'standalone' : `replying to #${m.replyTo}`}) while ${waiting.join(', ')} waited: ${made}`
        );
      // Any player's training, the owner's in any chat: `loregame-state` folds the owner's success
      // into the readiness (the shell's parser pairs it too, as the watch did, D248).
      const { training } = answers;
      if (waiting.length > 0)
        logHeard(
          any !== undefined
            ? `/accumulo ${any.reply.result}, ${any.owner ? 'the owner' : any.player}'s`
            : training !== undefined
              ? `/allenati ${training.reply.result}, ${training.owner ? 'the owner' : training.player}'s`
              : 'no answer of theirs'
        );
      if (training !== undefined) trainingOf(m, training);
      for (const late of answers.lateTraining) trainingOf(late.message, late.answer);
      market(m, self, input);
      // A gift, its giver's (the answer names the receiver alone, and replies to nothing), or the
      // owner's notice of one received; each of the owner's once, answer and notice (§5.10).
      const gift = gifts.answer(m, self, input);
      if (gift !== undefined) giftOf(m, gift);
      for (const late of gifts.takeLate()) giftOf(late.message, late.answer);
      // A profile, its player's: it names them (§5.5). A photo, their profile picture (#31).
      const profile = bots ? parseProfile(m.text) : undefined;
      if (profile !== undefined)
        publish(
          PROFILE_EVENT,
          {
            chat: m.chat,
            ...profile,
            owner: self !== undefined && profile.player.toLowerCase() === self.toLowerCase(),
            message: m.id ?? null,
            // A link's preview is not the player's picture (#36): `photo` would fetch the page's.
            media: m.media === undefined || m.media.kind === 'preview' ? null : m.media.kind,
            ...old,
          },
          m.time
        );
      // A level-up, whatever brought it, for the player the message is about (§5.4).
      if (m.own !== true && m.senderUsername?.toLowerCase() === LOREGAMEBOT.toLowerCase()) {
        // A reset of the game, done (§5.9, #28): the season starts again.
        if (m.text.trim() === RESET_DONE)
          publish(RESET_EVENT, { chat: m.chat, message: m.id ?? null, ...old }, m.time);
        const { levelUp } = splitLevelUp(m.text.normalize('NFC'));
        const by = isPrivate(m)
          ? { player: self ?? '', owner: true }
          : m.replyTo !== undefined
            ? players.whose(m.chat, m.replyTo, self)
            : training === undefined
              ? undefined
              : { player: training.player, owner: training.owner };
        if (levelUp !== undefined && by !== undefined)
          publish(
            LEVEL_UP_EVENT,
            {
              chat: m.chat,
              player: by.player,
              owner: by.owner,
              ...levelUp,
              message: m.id ?? null,
              ...old,
            },
            m.time
          );
        // The skills menu and the answers to /equipaggia name nobody: they reply to the player's
        // command, which they are about only if it was that command (a refusal like "Non possiedi
        // l'oggetto!" is other commands' too, and is not read).
        const to = (word: string) => answerTo(m, word, self);
        const menu = parseSkillMenu(m.text);
        const menuOf = menu === undefined ? undefined : to(SKILLS_COMMAND);
        if (menu !== undefined && menuOf !== undefined)
          publish(SKILLS_EVENT, { chat: m.chat, ...menuOf, ...menu, ...old }, m.time);
        const equip = parseEquip(m.text);
        const equipOf = equip === undefined ? undefined : to(EQUIP_COMMAND);
        if (equip !== undefined && equipOf !== undefined)
          publish(EQUIPMENT_EVENT, { chat: m.chat, ...equipOf, ...equip, ...old }, m.time);
        listed(m, self);
        shop(m, self, m.time);
        picker(m);
        // A generator's confirmation, the player's whose command it replies to (in private, the
        // owner's; else no one's known); its outcome, paired with it (§5.13).
        const asker: { player: string; owner: boolean } =
          m.replyTo === undefined
            ? isPrivate(m)
              ? { player: self ?? '', owner: true }
              : { player: '', owner: false }
            : (players.whose(m.chat, m.replyTo, self) ??
              (isPrivate(m) ? { player: self ?? '', owner: true } : { player: '', owner: false }));
        // A recipe being created: its preview kept (an edit replaces it).
        previewed(m);
        if (generations.asked(m, asker, m.time)) keepWaiting();
        // An outcome held for this message, before this one's own.
        release();
        outcome(m);
        usePicture(m, self);
        // The moving box opened: it names its player.
        const box = parseBox(m.text);
        if (box !== undefined)
          publish(
            USED_EVENT,
            {
              chat: m.chat,
              player: box.player,
              owner: self !== undefined && box.player.toLowerCase() === self.toLowerCase(),
              item: BOX,
              found: box.found,
              ...old,
            },
            m.time
          );
        // The recipes (§5.14): each answer names its player.
        const whom = (p: string) => ({
          player: p,
          owner: self !== undefined && p.toLowerCase() === self.toLowerCase(),
        });
        const recipes = parseRecipes(m.text);
        if (recipes !== undefined)
          publish(
            RECIPES_EVENT,
            { chat: m.chat, ...whom(recipes.player), recipes: recipes.recipes, ...old },
            m.time
          );
        const needs = parseRecipeNeeds(m.text);
        if (needs !== undefined)
          publish(
            RECIPE_EVENT,
            {
              chat: m.chat,
              ...whom(needs.player),
              name: needs.name,
              lacking: needs.lacking,
              held: needs.held,
              message: m.id ?? null,
              ...old,
            },
            m.time
          );
        const made = parseRecipeMade(m.text);
        if (made !== undefined)
          publish(
            RECIPE_MADE_EVENT,
            {
              chat: m.chat,
              ...whom(made.player),
              used: made.used,
              made: made.made,
              story: made.story,
              answer: m.id ?? null,
              ...old,
            },
            m.time
          );
        // Neutrality (§5.9): a ticket's answer names its player; its end is told the owner alone, in
        // private.
        const neutral = parseNeutrality(m.text);
        const neutralOf =
          neutral?.kind === 'neutralized'
            ? {
                player: neutral.player,
                owner: self !== undefined && neutral.player.toLowerCase() === self.toLowerCase(),
              }
            : neutral?.kind === 'restored' && isPrivate(m)
              ? { player: self ?? '', owner: true }
              : undefined;
        if (neutral !== undefined && neutralOf !== undefined)
          publish(
            NEUTRAL_EVENT,
            { chat: m.chat, ...neutralOf, kind: neutral.kind, ...old },
            m.time
          );
        // A move or a place (/vai, /v), the player's whose command it replies to; and any place's
        // requirements the bot states, whoever asked (they are the game's).
        const travel = parseTravel(m.text);
        const traveller =
          travel === undefined ? undefined : (to(TRAVEL_COMMAND) ?? to(TRAVEL_ALIAS));
        if (travel !== undefined && traveller !== undefined)
          publish(
            TRAVEL_EVENT,
            { chat: m.chat, ...traveller, ...travel, answer: m.id ?? null, ...old },
            m.time
          );
        const here = travel?.kind === 'here' && travel.requirements !== null ? [travel] : [];
        for (const r of [
          ...here.map((h) => ({ place: h.place, requirements: h.requirements as Requirements })),
          ...placeRequirements(m.text),
        ]) {
          // The items the player holds are theirs, on the move: the place's are the game's, and so
          // are the guardians made (listed as made for every player once one is).
          publish(
            REQUIREMENTS_EVENT,
            { chat: m.chat, place: r.place, ...r.requirements, message: m.id ?? null, ...old },
            m.time
          );
        }
      }
      // Any message may be the one an outcome waited for, or tell a content published otherwise.
      release();
      retold(m.time);
    });
    // The skills menu, as its buttons change it (D144): the bot edits the menu at each point spent.
    // An edit of a menu replying to a player's /abilita is that player's menu now, published at the
    // edit's time; every other edit is ignored, as the game ignores them (a command edited is not
    // played again). A shell before D144 offers no edits: the next menu or profile tells instead.
    chat.onEdit?.((m) => {
      if (m.own === true || m.senderUsername?.toLowerCase() !== LOREGAMEBOT.toLowerCase()) return;
      listed(m, chat.self());
      shop(m, chat.self(), m.edited ?? m.time);
      picker(m);
      // A /usa's picture, edited: its latest version (#33).
      usePicture(m, chat.self());
      // A recipe's preview, edited while its buttons are pressed (#24): the last version counts.
      previewed(m);
      // A generator's confirmation, its button pressed: its buttons are gone.
      if ((m.buttons ?? []).length === 0) {
        if (generations.pressed(m, m.edited ?? m.time)) keepWaiting();
        // One no template read, too.
        if (flows.pressed(m, m.edited ?? m.time))
          ctx.store.write(FLOWS_DOC, { flows: flows.kept() });
      }
      release();
      const menu = parseSkillMenu(m.text);
      const of = menu === undefined ? undefined : answerTo(m, SKILLS_COMMAND, chat.self());
      if (menu === undefined || of === undefined) return;
      publish(
        SKILLS_EVENT,
        { chat: m.chat, ...of, ...menu, edited: true, ...(m.playback ? { playback: true } : {}) },
        m.edited ?? m.time
      );
    });
    const turns = instance.interface as TurnParserInterface;
    return {
      ...instance,
      stop: async () => {
        ctx.clock.clearTimeout(tick);
        for (const timer of holds) ctx.clock.clearTimeout(timer);
        await instance.stop?.();
      },
      interface: {
        actions: {
          // The account never hears its own sends: the watches learn of the player's here, as the
          // parser does, to pair their answers.
          sent: (sent: SentCommand) => {
            // A player sends nothing while the owner's flow is open (the readiness holds every
            // command); one sent all the same while it waits for input is its input, as the
            // owner's by hand: no turn, no answer waited for (#27).
            const input = flows.waitsForInput();
            // The accumulo's and the training's watches first: an answer of the bot's heard before
            // its send was told (#16) is paired now, and the shell's parser, told next, pairs the
            // message it held for it with the same send (D248).
            asked.sent(sent, input);
            trained.sent(sent, input);
            const lateAccumulo = asked.takeLate();
            const lateTraining = trained.takeLate();
            tookLate(lateAccumulo, lateTraining);
            if (input)
              ctx.log.warn(
                `${sent.command ?? 'a turn'} #${sent.id ?? '?'} was sent in ${sent.chat} while the owner's /genera… flow waited for input: its input, not counted as sent`
              );
            else turns.actions.sent(sent);
            changed(health.sent(sent));
            flows.sent(sent, ownerKey());
            for (const late of flows.takeLate()) flowOf(late.m, late.heard);
            keepSaid(sent.t);
            gifts.sent(sent, input);
            for (const w of [marketAsked, invests, cashouts]) w.sent(sent, input);
            // An answer heard before its send was told (#16): paired now.
            for (const late of lateAccumulo) accumuloOf(late.message, late.answer);
            for (const late of lateTraining) trainingOf(late.message, late.answer);
            for (const late of gifts.takeLate()) giftOf(late.message, late.answer);
            for (const w of [marketAsked, invests, cashouts])
              for (const late of w.takeLate())
                marketOf(late.message, late.answer.reply, late.answer);
            if (
              !input &&
              (asked.isCommand(sent.command ?? '') || trained.isCommand(sent.command ?? ''))
            )
              ctx.log.info(
                `waits for the answer to ${sent.command} #${sent.id ?? '?'} in ${sent.chat}`
              );
            players.sent(sent, chat.self());
            // A `/usa` of the owner's waits for its answer; one heard before it, paired now (#37).
            uses.sent(sent, input);
            for (const late of uses.takeLate()) usePicture(late.message, chat.self());
          },
        },
      },
    };
  },
};

/** The module's plugin entry (MegaBotTron1999's docs/bot-os-api.md §7.2). */
export const plugins: Plugin[] = [loregamePlugin];
