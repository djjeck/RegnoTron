/**
 * The `loregame-state` plugin: the owner's state at @LoreGameBot, kept by MegaBotTron1999's
 * `statePlugin` (its docs/bot-os-api.md §5, bot-os.md D72) from the `loregame` parser's turns, with
 * the reducer of `src/loregame-state.ts`, which says what it keeps and how.
 *
 * - **Its inputs:** `events`, required, bound to the `loregame` parser's events output (the
 *   namespace `loregame`): its turns, sends, answers, bans, accumulo and trainings. It resumes from its cursor
 *   in the event log, so nothing is applied twice, and what the parser published while it was down
 *   is applied at its next start. `parser`, required, bound to the `loregame` parser's interface:
 *   the sends a shell player tells it of, handed on (MegaBotTron1999's bot-os.md D141).
 * - **The owner's readiness** (D141): each of @LoreGameBot's commands' readiness, the section
 *   `readiness`, which a shell player binds to (`state.ready`, `state.commands`, `state.bot`,
 *   `actions.sent`): reduced from the parser's events by the shell, with the accumulo's and the
 *   training's mechanics, and the owner's ban, their `/accumulo` answers and their trainings folded
 *   in (`foldReadiness`), so no wrapper of the parser's patches it.
 * - **Its sections:** `owner` (when its state last changed, and the owner's name in the bans),
 *   `bans` (the banned players, with when each ban ends) and `inventory` (an estimate: the items
 *   the turns gained, `exact` once a listing says so).
 * - **Freshness:** a turn that gains is a `delta` of the inventory; one cut off at Telegram's limit
 *   is an `uncertain` one.
 * - **Its interface:** `state.get`, `state.freshness`, `state.count({ name })` (how many of an
 *   item the owner holds), `state.held()` (every item held, with its count), `state.ban({ player? })`
 *   (a player's ban, the owner's unless named) and `state.bans()` (every banned player).
 * - **The bot's health** (`state.health()`, docs/game-bots.md §5.16): whether it is answering now,
 *   as the parser's `loregame.health` tells each change, with its latest outages.
 * - **The accumulo** (`state.accumulo()`): the turns counted since it was last emptied, the bot's
 *   word that it is full (`ready`), and the `drift` between the two.
 *   `loregame-state.accumuloReady`, `accumuloUsed` and `accumuloDrift` announce each change from
 *   live news.
 * - **The players** (`state.player({ name })`, and `state.players()`, each one known by reference):
 *   every player's turns the account reads, the
 *   owner's included, kept by reference (their id, else their username alone): their name and level in the game, their turns seen, those a
 *   "too soon" told of (played in their private chat, which the account does not read), their rest,
 *   their accumulo, their trainings, their XP and level-ups, their last profile
 *   (`state.profile({ player?, stat? })`: whole, or one stat by its dotted path), and their stats
 *   now (`state.stat({ player?, stat })`: the profile's, moved by each command read since, each with
 *   whether it is still exact), each a floor of what they did (src/players.ts, src/stats.ts). A
 *   profile that says otherwise of a stat held exactly is announced as `loregame-state.statsDrift`.
 * - **Inventories and places:** `state.inventory({ player? })` and `state.holders({ item })`
 *   (every player's items, and who holds one); `state.places()` (each place's level, items and
 *   guardians asked, when those were told, and its exits; a seed's, tools/media-seed, taken at
 *   the next start where those held are older, or none), `state.guardians()` (the places a guardian has been made at,
 *   by anyone, as told), `state.trip({ to, player?, at? })` (a trip planned before it is made:
 *   its way, and what each step takes of the player, src/trips.ts) and `state.reach({ player? })`
 *   (how far a player can move now, up their ladder and down it and back, src/reach.ts, the walk
 *   of src/walk.ts with the state's recipes).
 * - **The market** (docs/game-bots.md §5.11): `state.market()` (the companies there are, by id, each
 *   its name and latest value; and the bot's updates' schedule as their times teach it, the next
 *   due, those missed), `state.marketHistory({ company?, since?, until? })` (each company's values
 *   through time: those there are, and those gone, kept two weeks after their newest value) and `state.investments({ player? })` (a player's open
 *   investments, by company id, each worth now); each company's page in `market.companies`.
 *   `loregame-state.marketUpdated` announces each update, live. A seed of the
 *   market's history (tools/market-seed) is taken once, by the migration to 0.35.0, if its store
 *   holds one (`market-seed`).
 * - **The shop** (docs/game-bots.md §5.12): `state.shop({ player?, at? })` (the day's items, the same for
 *   everyone, each marked bought by the player, the owner unless named; and whether the day is
 *   today's) and `state.shopSeen()` (every item seen on sale, its first and latest day).
 *   `loregame-state.shopChanged` announces a new day's items, or the day's told otherwise, with
 *   those never seen on sale before, live.
 * - **The catalogue** (docs/game-bots.md §6): `state.catalogue()`, every item seen in the game, by
 *   name, those a recipe's ingredient picker names included (§5.14), its rarity (empty if not told yet)
 *   and tags, when and how first seen, and when the game itself first saw it
 *   (`seen`); `actions.catalogueForwarded` adds one a creation message forwarded to another bot
 *   names, a dated fact of the node's own log (no discovery), not seen by the game until a later
 *   sighting; `loregame-state.itemsCatalogued` announces those new to it, live.
 * - **The recipes** (docs/game-bots.md §5.14): `state.recipes()` (the game's, each one's level,
 *   what it takes and gives, then those known by their creation alone; each with its one
 *   `description`, and `described`, where it is recorded and whether the copies agree) and
 *   `state.recipe({ name, player? })` (one, by a part of its name, with a player's own: how many
 *   items they lack, and which). A creation tells its recipe's level and ingredients until an
 *   answer or a craft does, and what it said it gives is `gives`, apart from `made`, both the
 *   game's secret. Added, none known, by the migration to 0.44.0.
 * - **What the log tells of the creations** (src/backfill.ts): the migration to 0.85.0 leaves
 *   `creations-backfill`, and the next start reads the log once for the recipes' ingredients, the
 *   equipment's levels and the guardians' places the state lacks.
 * - **The creations kept without an author** (docs/game-bots.md §6.4, src/backfill.ts): at a start
 *   whose state holds one not looked for before, or a recipe without what it gives, the log's unread
 *   answers are read once for the confirmation that names it. No migration: the store keeps the ids
 *   looked for in vain (`authors-sought`).
 * - **A creation at risk** (docs/game-bots.md §6.4, src/at-risk.ts): the owner is told
 *   (`ctx.notify`) of each creation kept with no author, and of each new wording of the bot's in a
 *   player's flow that no template reads, live alone; what was told is kept (`risks`).
 * - **The pictures** (docs/game-bots.md §6.2, src/media.ts): each place's `media`, newest last,
 *   fetched once, at its first sight heard live (its creation card, else an arrival or a `/v`),
 *   through `photo`, an optional input bound to the account's `telegram-user` node (members
 *   `actions.photo`, MegaBotTron1999's D151); without it, each sight's source is kept, no bytes. The
 *   bytes are the node's files (D149), `sha256-<hex>`, the same picture kept once; `state.media({ id
 *   })` answers them. A seed of the exports' (tools/media-seed, `media-seed` in its store) is taken
 *   at the next start. The lists were added, empty, by the migration to 0.45.0.
 * - **Who created what** (#20, docs/game-bots.md §6.4, src/creations.ts): `creations`, the season's,
 *   by the outcome's message: each thing a generator made, its kind, name or story text, code, time
 *   and author. `state.creations({ player?, kind?, name?, text?, since? })` and `state.creation({
 *   id?, kind?, name?, text? })` read them; `actions.amendCreation` amends an author (each change
 *   kept, never overridden by a seed or a replay); `loregame-state.created` and `creationAmended`
 *   announce them. A story's picture, its outcome's photo, is fetched as a place's is and kept in
 *   its creation (`media`), a guardian's place (`place`) and what an item made usable holds
 *   (`content`) beside. A seed of the exports' (tools/creations-seed, `creations-seed` in its store) is
 *   taken at the next start. Added, empty, by the migration to 0.59.0.
 * - **Who discovered what** (docs/game-bots.md §6.6, src/discoveries.ts): `discoveries`, the
 *   season's: each item's first owner (its first drop for anyone, sighting in an inventory, craft,
 *   purchase, or gift, the giver's) and its first owner in a group chat (`group`), and each
 *   recipe's first craft (the item it gave, its story), with who and when.
 *   `state.discoveries({ kind?, since?, player? })` and `state.discovery({ kind, name })` read them;
 *   `loregame-state.discovery` announces each, from live news alone. Added, empty, by the migration
 *   to 0.61.0: a rebuild from the exports fills it. The migration to 0.63.0 finds each item an
 *   inventory holds by its holder, when the state last set it, unless found earlier (`ownedFound`);
 *   the migration to 0.76.0 gives each its `group` from what the state keeps (`groupFound`).
 * - **The guardians** (#31, docs/game-bots.md §6.7, src/bestiary.ts): `bestiary`, each guardian
 *   seen made or fought this season, by its exact name: its level, where it was seen, its pictures
 *   (fetched once, from its confirmation, else a turn that fought it). `state.bestiary({ name?,
 *   author? })` reads them, each with its author (its creation's) and latest picture.
 *   `actions.bestiaryForwarded` adds one a creation message forwarded to another bot names, or
 *   gives one known its picture, from that message's photo, a dated fact of the node's own log.
 *   Added, empty, by the migration to 0.68.0, which leaves `bestiary-backfill`: the next start
 *   reads the log once for them. Each start asks again for the pictures they lack (#32).
 * - **Profile pictures** (#31, docs/game-bots.md §6.1, src/profile-picture.ts): each player's
 *   `picture`, as the profiles the account reads show it (a profile is a photo, its picture the
 *   player's): fetched through `photo` at each profile heard live that carries one, or none as of a
 *   profile without one. `state.profilePicture({ player? })` reads it. Added, none known, by the
 *   migration to 0.69.0.
 * - **The items made usable's pictures** (#33, docs/game-bots.md §6.8, src/item-pictures.ts): a
 *   `/usa`'s photo answer (its latest version) of the one usable item its typed text names, and
 *   the image given at its creation, each fetched through `photo` as a place's is, with who used it
 *   or made it usable; a use naming several items or none, and one of a GIF or a picture sent as a
 *   file, told the owner. `state.itemPictures({ item? })` reads them. Added, empty, by the migration to
 *   0.70.0. A use is kept as soon as the reducer reads it (`unknown` until fetched), so a rebuild
 *   from the exports gives the past ones; each start asks for every use not fetched (0.71.0), and
 *   each past use not kept, or kept as `other`, is told the owner once (0.71.1). A use shown
 *   through a link preview (#36, 0.72.0) is fetched as a photo's, live only, its URL kept with it;
 *   one not built yet asked for at the first retry, one found without a picture `other`, untold.
 * - **What the items made usable hold** (docs/game-bots.md §6.9, src/contents.ts): any file of it,
 *   fetched through the account's `file` (a photo through `photo`) over the same input, live and at
 *   each start while wanted, and kept in the node's files; what is not kept says why in its
 *   creation's `saved`, and the owner is told. No limit but the node's file space.
 * - **A failed fetch** (#32), of any picture, is tried again after 1 min, 10 min, 1 h, 6 h and
 *   24 h (`PICTURE_RETRIES`), each a timer outside the queue, dropped once the picture is wanted no
 *   more; after the fifth it waits for its next sight.
 * - **A rebuild from exports** (#21, docs/game-bots.md §6.5, src/history.ts): a history in its store
 *   (`history`, tools/lore-history: every parser event a replay of the exports gave) is taken at
 *   the next start: the state starts empty and reduces the history and its own log together, each
 *   exported chat the export's within its span; the amended authors and the places' pictures of the
 *   state before are kept, and that state too, as `state-before-history`. Nothing is announced.
 *   The season starts at the later of the history's `since` (its latest reset) and the start the
 *   state before held, applied first; every event before it, of the history and of the log, is
 *   dropped (#28), and the state is no longer `stale`.
 * - **A reset of the game** (#28, docs/game-bots.md §6.1): `loregame.reset`, live or replayed, sets
 *   `season.since` to its time (unless the state holds a later start) and `season.stale`, and
 *   clears nothing. Seen live, the node tells the owner (`ctx.notify`) and stops (`ctx.stop`); at a
 *   start with no history to take and the state stale, it does so again. A rebuild from exports
 *   that include the reset recovers it, then the owner clears the stop.
 * - **Generator flows** (#27, docs/game-bots.md §5.13): `loregame.flow` keeps each player's flow
 *   open (`players.<key>.flow`, the owner's `owner.flow`: `{ flow, since, chat }`, or none), and
 *   the owner's holds every command of the readiness until it closes, as a ban does. Added, none
 *   open, by the migration to 0.66.0.
 * - **People by reference** (game-bots 0.67.0, src/player-ref.ts, docs/game-bots.md §6.3): every
 *   person the state keeps and announces is `{ id }` or `{ username }`, never both. Before applying
 *   an event that names an id, the node hands the reducer `loregame.identified` (the people
 *   directory's username for it, once a run), so that what is kept by that username alone moves to
 *   the id; a query that names a username asks by the id the directory gives it (`resolvedWho`),
 *   unless the state still keeps that player by the username. The migration to 0.67.0 translates
 *   the state kept (`withPlayerRefs`).
 * - **A bot is no player** (docs/game-bots.md §6.3): a person the event names (its player, a
 *   gift's receiver) whom the people directory knows to be a bot is learned before the event is
 *   applied, live (`learnBots`), and at each start every person the state keeps is looked up
 *   (`sweepBots`), so that one the directory had not seen is swept out once it has. Each is written
 *   to the node's own log as a dated fact (`loregame-state.bot`), read back as `loregame.bot`, so
 *   that a rebuild keeps it; the reducer keeps nothing of it as a player, and no profile picture of
 *   it is fetched. No sender is filtered: the game's own messages are a bot's. Added, none known, by
 *   the migration to 0.82.0.
 * - **Item names** (docs/game-bots.md §6.10, src/item-names.ts): two catalogued names that look
 *   alike are a question to the owner, who is told of each once (`ctx.notify`), those found at one
 *   start in one notice. `actions.answerItemNames` is the owner's answer, a dated fact of the node's
 *   own log (`loregame-state.names`), read back as `loregame.names`; `state.itemNames` reads the
 *   pairs, `state.itemName` and `state.itemLinks` the current name of one that was renamed.
 *   `loregame-state.itemNamesRaised`, `itemNamesSettled` and `itemNamesAnswered` announce them. Every
 *   query is answered with the links applied (src/linked.ts), a name given to it included;
 *   `state.get` alone gives the records as kept, each under the name it was seen with. Added by the
 *   migration to 0.87.0, which raises the pairs of the catalogue and leaves `names-backfill`: the
 *   next start reads the log once for what it tells of them. Each start raises any the catalogue
 *   holds and never asked about (a module whose comparison finds more), and only then reads the log
 *   for those.
 * - **The items the ingredient menu misses** (docs/game-bots.md §6.11, src/looks.ts): a complete look
 *   at the menu of `/generaricetta` raises a question for each catalogued item it should list and does
 *   not. The owner is told of what each finds new in one notice (`ctx.notify`), live alone, each once
 *   (`looks-told`). `actions.answerMissingItem` is the owner's answer, a dated fact of the node's own
 *   log (`loregame-state.missing`), read back as `loregame.missing`; `actions.answerMissingItems`
 *   takes several as one fact and one change of the state, whatever their number, since each change
 *   costs a check and a write of the whole state, and every consumer's reads again;
 *   `state.missingItems` and `state.menuLooks` read them, and a catalogue's entry says `removed`.
 *   `loregame-state.menuLookFound`, `missingItemAnswered`, `missingItemsAnswered` and
 *   `missingItemFound` announce them. The section is absent until a page of the menu is heard: no
 *   migration. A start that finds a look kept without what it listed (by game-bots 0.87.6) reads the
 *   menu's pages in the log for it, once (`menus-read`).
 * - **Its events:** `loregame-state.banned` (a player's ban set or changed, with its end and
 *   whether they are the owner) and `loregame-state.unbanned` (ended: `lifted`, as the bot served
 *   them again, or `expired`), each for any player, from live news alone (not history).
 * - **Its config:** `pin`, by default `inventory.held` (how many items the owner holds) and
 *   `owner.as_of` (when it last changed), the line of its card. The season's start
 *   (`season.since`, which the players' high-water marks count from, #18) is no config: only a
 *   reset sets it, live, replayed or as a history's `since` (#28); a sighting before it is never
 *   kept (#25).
 * - **Its queries' answers are kept until the state changes** (MegaBotTron1999's D227): the shell
 *   hands a query the live state and copies its answer, so each query that works one out keeps it
 *   by the state's identity and its input (`keptByState`, src/kept.ts). The reducer never changes
 *   the state it is handed, nor does a query.
 *
 * It never sends, and announces each change as `loregame-state.changed`, the sections changed; an
 * event its reducer refuses is recorded as `loregame-state.refused`.
 */
import {
  type BusEvent,
  type EventHandler,
  type FetchFile,
  type FetchPhoto,
  fileResultSchema,
  type Instance,
  type LogCursor,
  type LogTail,
  type Media,
  mediaField,
  type MediaResult,
  mediaResultSchema,
  type PeopleReader,
  type Plugin,
  type PluginContext,
  sniffMime,
  type TimerHandle,
} from '@megabottron1999/core';
import { type ReadinessState } from '@megabottron1999/turns/readiness.ts';
import {
  STATE_DOC,
  statePlugin,
  type StateQuery,
  type StateSpec,
} from '@megabottron1999/turns/state-plugin.ts';
import { isPrivate } from '@megabottron1999/turns/turn-parser.ts';
import { z } from 'zod';
import { ACCUMULO } from '#src/accumulo.ts';
import { type NotRead, type RisksKept, RiskWatch } from '#src/at-risk.ts';
import { createdFactsIn, lackingIn, recoveredIn } from '#src/backfill.ts';
import {
  type Bestiary,
  BESTIARY_EVENT,
  BESTIARY_TYPES,
  pictureOf,
  pictureSourceOf,
  sightingsInLog,
} from '#src/bestiary.ts';
import { companiesFromNames, type CompanyPage, type Gone, idOf, purged } from '#src/companies.ts';
import { type Saved, savedAtFirst, type Seeking } from '#src/contents.ts';
import {
  corrected,
  correctionSchema,
  type Creation,
  CREATION_KINDS,
  creationSchema,
  doubted,
} from '#src/creations.ts';
import {
  itemDiscoverySchema,
  itemOwnershipSchema,
  recipeDiscoverySchema,
} from '#src/discoveries.ts';
import { contentKindOf, fitsWhat, type UtilityContent } from '#src/generators.ts';
import {
  BEFORE_HISTORY,
  HISTORY,
  type History,
  historySchema,
  keptAcross,
  mergeHistory,
} from '#src/history.ts';
import {
  currentItemName,
  type ItemLink,
  itemLinkSchema,
  itemLinksOf,
  itemPairSchema,
  type ItemPairView,
  itemPairViewSchema,
  NAME_ANSWERS,
  nameAnswerSchema,
  type NamesAnswered,
  raisedText,
} from '#src/item-names.ts';
import {
  itemAskOf,
  itemMediaOf,
  unfetchableText,
  unmatchedText,
  usableMatches,
  usesWanted,
} from '#src/item-pictures.ts';
import { keptByState } from '#src/kept.ts';
import { linked, nameLinksOf, nameNow } from '#src/linked.ts';
import {
  FOUND,
  type Look,
  type LookFound,
  lookFoundSchema,
  lookText,
  menuLooksSchema,
  MISSING_STATUSES,
  type MissingAnswered,
  missingAnswerSchema,
  missingAnswersSchema,
  type MissingItem,
  missingItemSchema,
  sameLook,
} from '#src/looks.ts';
import {
  type Accumulo,
  accumuloOf,
  AMEND_EVENT,
  announce,
  banOf,
  bestiaryOf,
  BOT_EVENT,
  BOT_RECORD,
  catalogueNow,
  catalogueOf,
  catalogueSeen,
  CONSUMES,
  CORRECTED_EVENT,
  CORRECTED_RECORD,
  CREATED_FACTS_EVENT,
  creationOf,
  CREATIONS_EVENT,
  creationsOf,
  DESCRIBED,
  discoveriesView,
  discoveryOf,
  foldReadiness,
  FORWARDED_EVENT,
  FORWARDED_RECORD,
  forwardedTells,
  freshness,
  groupFound,
  GUARDIAN_FORWARDED_EVENT,
  GUARDIAN_FORWARDED_RECORD,
  held,
  highWaterOf,
  holdersOf,
  holdsUnraised,
  holdsUnreadLook,
  IDENTIFIED_EVENT,
  initialAccumulo,
  initialHealth,
  initialInventory,
  initialMarket,
  initialPlayer,
  initialShop,
  initialState,
  initialTraining,
  initialXp,
  inventoryOfPlayer,
  investmentsOf,
  isOwner,
  type ItemNamesFilter,
  itemNamesOf,
  itemPicturesView,
  keyIn,
  latestFound,
  LORE_READINESS,
  LOREGAME_STATE,
  type LoreState,
  markAt,
  marketHistory,
  marketNow,
  mediaEntryOf,
  menuLooksOf,
  MENUS_LOG_EVENT,
  menusInLog,
  MISSING_EVENT,
  MISSING_RECORD,
  missingAnswersOf,
  type MissingFilter,
  missingItemsOf,
  missingRefused,
  NAMES_EVENT,
  NAMES_LOG_EVENT,
  NAMES_RECORD,
  namesInLog,
  namesOf,
  namesRefused,
  ownedFound,
  ownerKey,
  peopleKept,
  PINS,
  placesOf,
  type Player,
  playerOf,
  playersKnown,
  profileOf,
  profilePictureOf,
  recipeOf,
  recipesOf,
  reduce,
  SAVED_EVENT,
  SEASON_EVENT,
  seenThisSeason,
  shopOf,
  sightingOf,
  SIGHTINGS_EVENT,
  stateSchema,
  STATING_TYPES,
  statOf,
} from '#src/loregame-state.ts';
import { type Point } from '#src/market.ts';
import {
  imageSize,
  MEDIA_EVENT,
  type MediaEntry,
  mediaEntrySchema,
  mediaFileOf,
  mediaIdOf,
  type Sight,
  sightOf,
  wantsPicture,
} from '#src/media.ts';
import { isId, type PlayerRef, playerRefSchema } from '#src/player-ref.ts';
import {
  CONTENT_EVENT,
  FLOW_REFUSED_EVENT,
  GENERATED_EVENT,
  INGREDIENTS_EVENT,
  LOREGAME_PARSER,
  PLAYER_TURN_EVENT,
  PROFILE_EVENT,
  REQUIREMENTS_EVENT,
  RESET_EVENT,
  TRAVEL_EVENT,
  USE_PICTURE_EVENT,
} from '#src/plugins/loregame.ts';
import { type ProfilePictureView } from '#src/profile-picture.ts';
import { reachOf } from '#src/reach.ts';
import { statsOf } from '#src/stats.ts';
import { tripOf } from '#src/trips.ts';

/** What a migration works on: a staged copy of the plugin's store. */
interface Store {
  read<T>(name: string): T | undefined;
  write(name: string, value: unknown): void;
}

/** Every item the owner holds, with its count: kept until the state changes (`src/kept.ts`). */
const heldKept = keptByState((s: LoreState, _: undefined) => held(s));

/** A discovery as the queries answer it: an item's with its first ownership in a group chat. */
const discoveryOutput = z.looseObject({
  kind: z.string(),
  name: z.string(),
  at: z.string(),
  group: itemOwnershipSchema
    .nullable()
    .optional()
    .describe(
      "An item's first ownership in a group chat: the discovery itself if in a group; null while every one was in a private chat"
    ),
});

/** A recipe as the queries answer it: the game's facts, with its one description. */
const recipeOutput = z.looseObject({
  ingredients: z.array(z.unknown()),
  description: z
    .string()
    .nullable()
    .describe(
      "Its description: its creation's text, else its first craft's story; none if neither"
    ),
  described: z
    .enum(DESCRIBED)
    .nullable()
    .describe(
      "Where its description is recorded: its creation alone, its discovery alone, both word for word, or both differing (mismatch: the creation's is taken); none without one"
    ),
  gives: z
    .object({ item: z.string(), rarity: z.string() })
    .nullable()
    .describe(
      "What its creation said it makes, as the item was called then (made is what a craft showed); null if not known. The game's secret until the recipe is made: for choosing alone, never shown to players, nor to anything that writes to them"
    ),
});

/** The state's queries (MegaBotTron1999's D227): each on the live state, its answer copied. */
const QUERIES: Record<string, StateQuery<Kept>> = {
  discoveries: {
    help: "Who discovered what this season, the earliest first: each item's first drop for anyone, first sighting in an inventory, or first craft, first purchase (the buyer), or first gift (the giver), and its first such ownership in a group chat (group: the discovery itself if in a group; null while every one was in a private chat); each recipe's first craft, the item it gave and its story; of a kind, at or after a time, by a discoverer (username or id)",
    input: z.object({
      kind: z.enum(['item', 'recipe']).optional(),
      since: z.string().optional().describe('At or after (ISO)'),
      player: z.string().optional().describe('The discoverer: their id, or username in any case'),
    }),
    output: z.array(discoveryOutput),
    run: keptByState((s: LoreState, input: Parameters<typeof discoveriesView>[1]) =>
      discoveriesView(s, input)
    ),
  },
  discovery: {
    help: "One discovery: an item's by its exact name, with its first ownership in a group chat (group), a recipe's by its name (else the item it gave's); none if not discovered this season",
    input: z.object({ kind: z.enum(['item', 'recipe']), name: z.string() }),
    output: discoveryOutput.nullable(),
    run: keptByState((s: LoreState, input: Parameters<typeof discoveryOf>[1]) =>
      discoveryOf(s, input)
    ),
  },
  creations: {
    help: 'Who created what this season (#20), the earliest first: each thing a generator made, its kind, name or story text, code, when, and its author; a recipe’s `gives` (the game’s secret until the recipe is made: never shown to players), a guardian’s `place`, what an item made usable holds (`content`), a story’s picture (`media`, each entry’s id for `media({ id })`); by a player (username or id), a kind, an exact name or story text, made since a time',
    input: z.object({
      player: z.string().optional(),
      kind: z.enum(CREATION_KINDS).optional(),
      name: z.string().optional().describe('Its exact name, emoji and all'),
      text: z.string().optional().describe("A story's exact text"),
      since: z.string().optional().describe('Made at or after (ISO)'),
    }),
    output: z.array(z.looseObject({ id: z.string(), kind: z.string() })),
    run: keptByState((s: LoreState, input: Parameters<typeof creationsOf>[1]) =>
      creationsOf(s, input)
    ),
  },
  creation: {
    help: "One creation (#20): by its id, or the season's earliest of a kind by its exact name or a story's text; none if not known (its author unknown)",
    input: z.object({
      id: z.string().optional(),
      kind: z.enum(CREATION_KINDS).optional(),
      name: z.string().optional(),
      text: z.string().optional(),
    }),
    output: z.looseObject({ id: z.string(), kind: z.string() }).nullable(),
    run: keptByState((s: LoreState, input: Parameters<typeof creationOf>[1]) =>
      creationOf(s, input)
    ),
  },
  bestiary: {
    help: 'The guardians this season (#31), the earliest first: each one made or fought, by its exact name (emoji and all), its level, its author (its creation’s: an id, else a username; none if not known), its creation’s id, the place it was made at (`place`, its code; none if not known), and its latest picture (`picture`: its id, for `media({ id })`; none if none kept) with every one kept (`media`); one by its exact name, or those an author made (username or id)',
    input: z.object({
      name: z.string().optional().describe('Its exact name, emoji and all'),
      author: z.string().optional().describe('Who made it: their id, or username in any case'),
    }),
    output: z.array(z.looseObject({ name: z.string(), level: z.number().nullable() })),
    run: keptByState((s: LoreState, input: Parameters<typeof bestiaryOf>[1]) =>
      bestiaryOf(s, input)
    ),
  },
  itemPictures: {
    help: "The items made usable whose picture the game showed (#33), in name order: each one's latest picture from a /usa (`use`: who used it, when, and the picture; none if none) and from its creation (`creation`: who made it usable, when, the picture; none if none), and every one kept, oldest first (`pictures`); each picture's id is for `media({ id })`, and its `url` the page of the link preview a use showed it through (#36), none for a photo. One by its exact name",
    input: z.object({ item: z.string().optional().describe('Its exact name, emoji and all') }),
    output: z.array(z.looseObject({ item: z.string() })),
    run: keptByState((s: LoreState, input: { item?: string | undefined }) =>
      itemPicturesView(s, input)
    ),
  },
  ban: {
    help: "A player's ban (the owner's unless named), when it ends: none if the state holds none; it may have ended by now",
    input: z.object({ player: z.string().optional() }),
    output: z.object({ until: z.string().nullable(), since: z.string() }).nullable(),
    run: keptByState((s: LoreState, input: { player?: string }) => banOf(s, input.player)),
  },
  accumulo: {
    help: "The owner's accumulo: the turns counted, the bot's word that it is full (`ready`), and where the two disagreed",
    output: z.looseObject({
      as_of: z.string().nullable(),
      count: z.number(),
      exact: z.boolean(),
      max: z.number().nullable(),
      ready: z.boolean(),
      used_at: z.string().nullable(),
      locked: z.number().nullable(),
      drift: z.array(z.looseObject({ kind: z.string(), at: z.string() })),
    }),
    run: (s): Accumulo => accumuloOf(s),
  },
  mark: {
    help: "A player's high-water mark as of a time this season (the owner's unless named, by username or id): the highest ladder step they had been seen at by then, its code, and since when they held it; now without `at`; none before any",
    input: z.object({
      name: z.string().optional(),
      at: z
        .union([z.string(), z.number()])
        .optional()
        .describe('When: an ISO time or ms; now without it'),
    }),
    output: z.object({ step: z.number(), code: z.string(), since: z.string() }).nullable(),
    run: keptByState((s: LoreState, input: { name?: string; at?: string | number }) => {
      const p = input.name === undefined ? playerOf(s, ownerKey(s) ?? '') : playerOf(s, input.name);
      const at = typeof input.at === 'string' ? Date.parse(input.at) : input.at;
      return p === null ? null : markAt(p.steps_seen, s.season.since, at);
    }),
  },
  player: {
    help: 'A player as the turns and answers the account reads tell (by username or id): their name and level in the game, their turns seen and unseen, their rest, their accumulo, their trainings, the XP seen and their level-ups; none if never heard of',
    input: z.object({ name: z.string() }),
    output: z.looseObject({ turns: z.number(), unseen: z.number() }).nullable(),
    run: keptByState((s: LoreState, input: { name: string }) => playerOf(s, input.name)),
  },
  stat: {
    help: "A player's stat now (the owner's unless named), by its dotted path (xp, level, episode, coins, location, skills.Stoccaggio): its value, whether every change since their last profile was seen, and when it changed; none before a profile",
    input: z.object({ player: z.string().optional(), stat: z.string() }),
    output: z.object({ value: z.unknown(), exact: z.boolean(), as_of: z.string() }).nullable(),
    run: keptByState((s: LoreState, input: { player?: string; stat: string }) =>
      statOf(s, input.stat, input.player)
    ),
  },
  profile: {
    help: "A player's last profile (/info), the owner's unless named: whole, or one stat by its dotted path (level, xp, coins, skills.Stoccaggio, equipment.weapon.level); none if not known",
    input: z.object({ player: z.string().optional(), stat: z.string().optional() }),
    output: z.unknown(),
    run: keptByState((s: LoreState, input: { player?: string; stat?: string }) =>
      profileOf(s, input.player, input.stat)
    ),
  },
  profilePicture: {
    help: "A player's profile picture (#31), the owner's unless named (username or id), as their profiles show it: `picture`, as last seen (its id, for `media({ id })`; none if their latest profile showed none, or none was fetched), and `as_of`, when last seen so; `seen`, when a profile of theirs was last seen, and `shown`, whether it carried one (`seen` after `as_of`: its picture not fetched yet, or not fetchable); every picture kept (`media`). None before a profile of theirs was seen",
    input: z.object({ player: z.string().optional() }),
    output: z
      .looseObject({
        player: playerRefSchema.nullable(),
        picture: mediaEntrySchema.nullable(),
        as_of: z.string().nullable(),
        seen: z.string(),
        shown: z.boolean(),
      })
      .nullable(),
    run: keptByState((s: LoreState, input: { player?: string }) =>
      profilePictureOf(s, input.player)
    ),
  },
  bans: {
    help: 'Every banned player, with when their ban ends and when it was told',
    output: z.record(z.string(), z.object({ until: z.string().nullable(), since: z.string() })),
    run: (s) => s.bans,
  },
  inventory: {
    help: "A player's inventory (the owner's unless named): each item's count, rarity, tags and whether it is exact, and when a whole listing (/zaino) last set it; none for a player the state does not know",
    input: z.object({ player: z.string().optional() }),
    output: z.looseObject({ held: z.number(), listed: z.string().nullable() }).nullable(),
    run: keptByState((s: LoreState, input: { player?: string }) =>
      inventoryOfPlayer(s, input.player)
    ),
  },
  places: {
    help: "The game's places, by code: the level and the items entering each takes, one each, where one can go from it, and its pictures (`media`, newest last: each its id, for `media({ id })`, its kind, type and size, and where it was seen)",
    output: z.record(z.string(), z.looseObject({ name: z.string() })),
    run: (s) => placesOf(s),
  },
  guardians: {
    help: 'The guardians made, by the code of the place a guardian is asked from ("Almeno un guardiano generato da"): whether one has been made there by anyone, as last told',
    output: z.record(z.string(), z.boolean()),
    run: (s) => s.guardians,
  },
  market: {
    help: "The market now: the companies there are, by id, each its name (emoji included) and latest value, its change and direction, how it was told, and when; and the bot's updates, the interval their times teach, the last on schedule, the next due, and those missed",
    output: z.looseObject({ as_of: z.string().nullable() }),
    run: keptByState((s: LoreState) => marketNow(s)),
  },
  marketHistory: {
    help: "Each company's values through time, by id: those there are (those gone too with `gone`, kept two weeks after their newest value; one if named: its id, or a name it has or had), with its name and when it was gone (if it is), its points oldest first, between `since` and `until` (ISO; all without): each point's time, value, change, percentage, and how it was told (`update`, `forced`, `listing`)",
    input: z.object({
      company: z.string().optional(),
      since: z.string().optional(),
      until: z.string().optional(),
      gone: z.boolean().optional(),
    }),
    output: z.record(
      z.string(),
      z.object({
        name: z.string(),
        gone: z.string().nullable(),
        points: z.array(z.looseObject({ t: z.string(), value: z.number() })),
      })
    ),
    run: keptByState(
      (s: LoreState, input: { company?: string; since?: string; until?: string; gone?: boolean }) =>
        marketHistory(s, input)
    ),
  },
  investments: {
    help: "A player's open investments (the owner's unless named), by the company's id: its name, what is invested, the value it was entered at, its worth as last told, and `now`, its worth at the company's latest value; none for a player the state does not know",
    input: z.object({ player: z.string().optional() }),
    output: z.record(z.string(), z.looseObject({ now: z.number().nullable() })).nullable(),
    run: keptByState((s: LoreState, input: { player?: string }) => investmentsOf(s, input.player)),
  },
  shop: {
    help: "The shop's items for its day (the same for every player; `today`: its day is today's, in Italy), each with its rarity, tags and price, and whether the player (the owner unless named) has bought it, as their own listing of the day marked it (none: not known). `at` (ISO) is when `today` is told of, now by default",
    input: z.object({ player: z.string().optional(), at: z.string().optional() }),
    output: z.looseObject({
      day: z.string().nullable(),
      today: z.boolean(),
      items: z.array(z.looseObject({ item: z.string(), bought: z.boolean().nullable() })),
    }),
    run: (s, input: { player?: string; at?: string }) =>
      shopOf(s, input.at === undefined ? Date.now() : Date.parse(input.at), input.player),
  },
  shopSeen: {
    help: 'Every item the shop has been seen selling, by name: its rarity and tags, its first and latest day on sale (YYYY-MM-DD, in Italy), and on how many days',
    output: z.record(z.string(), z.looseObject({ first: z.string(), last: z.string() })),
    run: (s) => s.shop.seen,
  },
  catalogue: {
    help: 'Every item seen in the game, by name: its rarity (empty if not told yet) and tags as last told, when and how it was first seen (drop, level-up, inventory, gift, place, shop, generated, recipe, forwarded), and when the game itself first saw it (seen: by any sighting but a forwarded creation; null for a forwarded one not seen since); and, of one the owner said is no longer in the game (answerMissingItem), when they did (removed: offer it no more)',
    output: z.record(
      z.string(),
      z.looseObject({
        rarity: z.string(),
        first: z.string(),
        seen: z.string().nullable(),
        removed: z
          .string()
          .optional()
          .describe('When the owner said it is no longer in the game; absent if they did not'),
      })
    ),
    run: keptByState((s: LoreState, _: unknown) => catalogueNow(s)),
  },
  recipes: {
    help: "The game's recipes, by name: each one's level, what it takes (one of each item, with its rarity and tags) and what it gives (made, once seen made), as its creation, then any player's list and answers last told; then those known by their creation alone; each with its description (description: its creation's text, else its first craft's story; null if neither) and where that is recorded (described: creation, discovery, both word for word, or mismatch when the two differ; null without one), and what its creation said it makes (gives: the game's secret, never shown to players)",
    output: z.record(z.string(), recipeOutput),
    run: (s) => recipesOf(s, undefined),
  },
  recipe: {
    help: "A recipe, by its name or a part of it (as /ricetta, ignoring case, when one recipe alone has it): what it takes and gives, its description and where that is recorded, what its creation said it makes (gives: the game's secret, never shown to players), all as recipes, and a player's own (the owner's unless named): how many items they lack and which, as last told; none if no one recipe is named so",
    input: z.object({ name: z.string(), player: z.string().optional() }),
    output: recipeOutput.extend({ name: z.string(), player: z.unknown() }).nullable(),
    run: keptByState((s: LoreState, input: { name: string; player?: string }) =>
      recipeOf(s, input.name, input.player)
    ),
  },
  trip: {
    help: 'A trip planned (the owner\'s unless a player is named) to a place, by its code: the way from where they are through the places known, and each step\'s level, the items it takes (one each, up or down alike) and those they are known to lack or not known to hold, the guardians it asks and whether one has been made at each (by anyone; a neutral place asks none of a ticket holder), and for a neutral place whether "Neutralizzato" holds (not asked of "Il Neutrale"); ok true, false, or none when it cannot be told. `at` (ISO) is when, now by default',
    input: z.object({ to: z.string(), player: z.string().optional(), at: z.string().optional() }),
    output: z.looseObject({ to: z.string(), ok: z.boolean().nullable() }),
    run: (s, input: { to: string; player?: string; at?: string }) =>
      tripOf(s, input.to, input.at === undefined ? Date.now() : Date.parse(input.at), input.player),
  },
  reach: {
    help: "How far a player (the owner unless named) can move now: from where they are (back to their faction's ladder first, if on the neutral one), up it a step at a time, each step's level (a place's step, unchecked when theirs is unknown), guardians made and items taken from a copy of their inventory, an item not held crafted from the state's recipes. `reached` is K, the highest step of their ladder they can be at; `steps` what each place the walk entered took (its level, guardians and items, classified as `next`'s needs); `next` the step they stopped at, each item it takes classified (`needs`: held-exact, held-floor, craftable or missing, each sure or not, a craftable one with its craft tree, each ingredient as the walk drew it) and what they would lack; `top` when no place above is known; `unknown` why the walk could not be told (player, alignment, location, way back, requirements, guardian); `crafted` the recipes the walk made. `down`: on their own ladder, the deepest step they can walk down to and back up from (`deepest`, each step paid again), the depth that fails (`next`) and why not told (`unknown`, off ladder among them). What a craftable item says a recipe gives is the game's secret, as `made`",
    input: z.object({ player: z.string().optional() }),
    output: z.looseObject({
      player: playerRefSchema.nullable(),
      ladder: z.string().nullable(),
      from: z.string().nullable(),
      level: z.number().nullable(),
      path: z.array(z.string()),
      reached: z.object({ code: z.string(), step: z.number() }).nullable(),
      next: z.looseObject({ code: z.string() }).nullable(),
      top: z.boolean(),
      unknown: z.string().nullable(),
      crafted: z.array(z.string()),
      down: z
        .looseObject({
          deepest: z.object({ code: z.string(), step: z.number() }).nullable(),
          path: z.array(z.string()),
          next: z.looseObject({ code: z.string(), depth: z.number() }).nullable(),
          bottom: z.boolean(),
          unknown: z.string().nullable(),
        })
        .nullable(),
    }),
    run: keptByState((s: LoreState, input: { player?: string }) => reachOf(s, input.player)),
  },
  players: {
    help: 'Every player the state knows of, the owner first (if known), each by reference (their id, else their username): showing their username is the caller’s',
    output: z.array(playerRefSchema),
    run: keptByState((s: LoreState) => playersKnown(s)),
  },
  holders: {
    help: 'Who holds an item, by its exact name: each player the state knows of (the owner too), with how many and whether it is exact, most first',
    input: z.object({ item: z.string() }),
    output: z.array(
      z.object({
        player: playerRefSchema
          .nullable()
          .describe('Who, by reference: showing their username is the caller’s'),
        qty: z.number(),
        exact: z.boolean(),
      })
    ),
    run: keptByState((s: LoreState, input: { item: string }) => holdersOf(s, input.item)),
  },
  count: {
    help: 'How many of an item the owner holds, as the state estimates it',
    input: z.object({ name: z.string() }),
    output: z.number(),
    run: (s, input: { name: string }) => {
      const all = heldKept(s, undefined);
      return Object.hasOwn(all, input.name) ? (all[input.name] as number) : 0;
    },
  },
  health: {
    help: "Whether @LoreGameBot is answering now (docs/game-bots.md §5.16): up, suspect (silent for a minute while a command waits), down, or catching-up (replaying what it missed); since when, why, its last reply's latency, and its latest outages",
    output: z.looseObject({ state: z.string(), since: z.string().nullable() }),
    run: (s) => s.health,
  },
  held: {
    help: 'Every item the owner holds, with its count',
    output: z.record(z.string(), z.number()),
    run: (s) => heldKept(s, undefined),
  },
  itemNames: {
    help: "The item names that may be one item's, renamed by hand: each pair of catalogued names that look alike, of the same rarity (`old`, first seen earlier, and `new`), its `status` (open: not told; different: two items; same: one item, called `new` now), who gave it (`by`: the owner, or the evidence of the game's words, which only ever says different) and when (`at`), whether it only follows from other answers of the owner's (`settled`: it is asked no more while they stand), that `evidence`, when each name was first and last `seen`, whether the ingredient menu lists each (`menu`), what the data says of one still open, with why (`says`: a suggestion, never an answer), whether the older was given to a new item since (`recreated`), and whether the two were joined for good by it (`joined`); of a status, of an exact name",
    input: z.object({
      status: z.enum(NAME_ANSWERS).optional(),
      name: z.string().optional().describe('Either name of a pair, exactly'),
    }),
    output: z.array(itemPairViewSchema),
    run: keptByState((s: LoreState, input: ItemNamesFilter) => itemNamesOf(s, input)),
  },
  itemName: {
    help: 'The name an item has now, by one it had (its own if the owner linked none): what every other query answers it under. With `at`, the original time of the message that made it: an item made under an old name after the new one was first seen is another item, and keeps it. For many names, ask `itemLinks` once and resolve them with `currentItemName` (@regnotron/game-bots/item-names.ts)',
    input: z.object({
      name: z.string(),
      at: z
        .string()
        .refine((v) => !Number.isNaN(Date.parse(v)), 'not a time')
        .optional()
        .describe('When it was made (ISO)'),
    }),
    output: z.string(),
    run: (s, input: { name: string; at?: string }) =>
      currentItemName(itemLinksOf(s.names), input.name, input.at),
  },
  itemLinks: {
    help: 'Every link the owner made between two names of one item, for `currentItemName` (@regnotron/game-bots/item-names.ts): the `old` name and the `new`, when the new one was first seen (`since`), and whether the old name is a new item’s now (`joined`: it is for names dated before `since`)',
    output: z.array(itemLinkSchema),
    run: (s) => itemLinksOf(s.names),
  },
  missingItems: {
    help: "The items a complete look at the ingredient menu (/generaricetta) did not list, where it should have: each one's rarity, its `status` (open: not told; removed or exists: the owner's answer, answerMissingItem) and since when (`at`), the `first` and the `last` look that missed it, when it was first and last `seen`, and what it may be called now (`candidates`, the most alike first; if one is, answerItemNames says so). An absence proves nothing by itself. Without a status or an item, those said to exist are left out",
    input: z.object({
      status: z.enum(MISSING_STATUSES).optional(),
      item: z.string().optional().describe('An item, by any name it had, whatever its status'),
    }),
    output: z.array(missingItemSchema),
    run: keptByState((s: LoreState, input: MissingFilter) => missingItemsOf(s, input)),
  },
  menuLooks: {
    help: 'The latest complete look at each rarity of the ingredient menu (`coverage`: when, where, and how many items of it were listed), and the names it cuts short that no catalogued item explains (`unknown`: select each in the menu to have it read whole)',
    output: menuLooksSchema,
    run: keptByState((s: LoreState, _: unknown) => menuLooksOf(s)),
  },
};

/** The queries that name an item, by the field of their input that does. */
const BY_ITEM: Readonly<Record<string, string>> = {
  count: 'name',
  discovery: 'name',
  holders: 'item',
  itemPictures: 'item',
  missingItems: 'item',
};

/**
 * `queries` read with the links between item names applied (docs/game-bots.md §6.10): the state's
 * items each under its current name, and so an item an input names.
 */
function underCurrentNames(
  queries: Record<string, StateQuery<Kept>>
): Record<string, StateQuery<Kept>> {
  return Object.fromEntries(
    Object.entries(queries).map(([name, q]) => {
      const field = BY_ITEM[name];
      const run = (s: Kept, input: Record<string, unknown> | undefined): unknown => {
        const item = field === undefined ? undefined : input?.[field];
        const named =
          field !== undefined && typeof item === 'string' && input?.['kind'] !== 'recipe'
            ? { ...input, [field]: nameNow(nameLinksOf(s.names), item) }
            : input;
        return q.run(linked(s), named as never);
      };
      return [name, { ...q, run }];
    })
  );
}

/** What the node asks of its own state, on the live one: offered to no one. */
const OWN_QUERIES = {
  forwardedTells: {
    help: '',
    output: z.string(),
    run: (s: Kept, input: { item: string; at: string }) => forwardedTells(s, input.item, input.at),
  },
  namesRefused: {
    help: '',
    output: z.string().nullable(),
    run: (s: Kept, input: NamesAnswered) => namesRefused(s, input) ?? null,
  },
  holdsUnraised: { help: '', output: z.boolean(), run: (s: Kept) => holdsUnraised(s) },
  missingRefused: {
    help: '',
    output: z.string().nullable(),
    run: (s: Kept, input: MissingAnswered) => missingRefused(s, input) ?? null,
  },
  missingAnswers: {
    help: '',
    output: z.unknown(),
    run: (s: Kept, input: { answers: MissingAnswered[] }) => missingAnswersOf(s, input.answers),
  },
  holdsUnreadLook: { help: '', output: z.boolean(), run: (s: Kept) => holdsUnreadLook(s) },
  latestLook: { help: '', output: z.unknown(), run: (s: Kept) => s.looks?.latest ?? null },
  latestFound: { help: '', output: z.unknown(), run: (s: Kept) => latestFound(s) },
} satisfies Record<string, StateQuery<Kept>>;

/** The state, as `statePlugin` keeps it: an object of sections. */
type Kept = LoreState & Record<string, unknown>;

/** The queries that name a player, by the field of their input that does. */
const BY_PLAYER: Readonly<Record<string, string>> = {
  ban: 'player',
  bestiary: 'author',
  creations: 'player',
  discoveries: 'player',
  inventory: 'player',
  investments: 'player',
  mark: 'name',
  player: 'name',
  profile: 'player',
  profilePicture: 'player',
  reach: 'player',
  recipe: 'player',
  shop: 'player',
  stat: 'player',
  trip: 'player',
};

/**
 * A player a query names (an id, or a username in any case), as the state keeps them (game-bots
 * 0.67.0, at query time): a username, by the id the people directory gives it (`ctx.people`),
 * unless the state keeps them by that username still (the owner's, or a player's key: not
 * identified yet); an id, or a username no one knows, as it is.
 */
export function resolvedWho(s: LoreState, who: string, people: PeopleReader): string {
  if (isId(who) || isOwner(s, who) || keyIn(s, who) !== undefined) return who;
  return people.person(who)?.id ?? who;
}

/** `queries` with the player each names resolved first (`resolvedWho`), with `people` given. */
function resolving(
  queries: Record<string, StateQuery<Kept>>,
  people?: PeopleReader
): Record<string, StateQuery<Kept>> {
  if (people === undefined) return queries;
  return Object.fromEntries(
    Object.entries(queries).map(([name, q]) => {
      const field = BY_PLAYER[name];
      if (field === undefined) return [name, q];
      const run = (s: Kept, input: Record<string, unknown> | undefined): unknown => {
        const who = input?.[field];
        return q.run(
          s,
          (typeof who === 'string'
            ? { ...input, [field]: resolvedWho(s, who, people) }
            : input) as never
        );
      };
      return [name, { ...q, run }];
    })
  );
}
/** A record kept before 0.67.0 as a map of its own keys (players name things: `__proto__`). */
type Rec = Record<string, unknown>;
const recOf = (v: unknown): Rec => (typeof v === 'object' && v !== null ? (v as Rec) : {});
const mapRec = (v: unknown, f: (x: Rec, key: string) => unknown): Rec => {
  const out: Rec = {};
  for (const [k, x] of Object.entries(recOf(v)))
    Object.defineProperty(out, k, { value: f(recOf(x), k), enumerable: true, writable: true });
  return out;
};

/**
 * The reference to a person kept before 0.67.0 by an id and a username (`{ id, name }`), or by a
 * username alone: their id where known (given, else `idOf` the username), else the username; none
 * for neither.
 */
function refOfOld(
  id: unknown,
  name: unknown,
  idOf: (username: string) => string | undefined
): PlayerRef | null {
  if (typeof id === 'string' && id !== '') return { id };
  if (typeof name !== 'string' || name === '') return null;
  const known = idOf(name);
  return known === undefined ? { username: name } : { id: known };
}

/** A creation's author kept before 0.67.0 (`{ id, name, via }`), by reference. */
function authorRef(v: unknown, idOf: (username: string) => string | undefined): unknown {
  const a = recOf(v);
  if (Object.hasOwn(a, 'player')) return a;
  const { id, name, ...rest } = a;
  return { ...rest, player: refOfOld(id, name, idOf) };
}

/**
 * A state kept before 0.67.0 with every person named by reference (the migration to 0.67.0): an id
 * alone where the state knows it (an id it kept them by, the username its players last had), else
 * the username alone. The owner by `owner.player`; each player without the `name` kept beside their
 * id; each creation's author (and those of its history) and each discovery's discoverer; each
 * company page's leader and members, by the username the bot showed; a ban and the day's purchases
 * kept by a username the state knows the id of, by that id.
 */
export function withPlayerRefs(state: Rec): Rec {
  const players = recOf(state['players']);
  const owner = recOf(state['owner']);
  // The ids the state knows each username of (any case): its players', the owner's.
  const ids = new Map<string, string>();
  for (const [key, p] of Object.entries(players)) {
    const name = recOf(p)['name'];
    if (isId(key) && typeof name === 'string' && name !== '') ids.set(name.toLowerCase(), key);
  }
  if (typeof owner['id'] === 'string' && typeof owner['name'] === 'string')
    ids.set(owner['name'].toLowerCase(), owner['id']);
  const idOf = (username: string): string | undefined => ids.get(username.toLowerCase());
  const { name: ownerName, id: ownerId, ...ownerRest } = owner;
  /** A record kept by player key, each username the state knows the id of moved to it. */
  const byId = (v: unknown): Rec => {
    const out: Rec = {};
    const all = Object.entries(recOf(v));
    for (const [k, x] of all) {
      const id = isId(k) ? undefined : idOf(k);
      // Kept under its id when known, unless the id's own entry is kept too: that one wins.
      const key = id !== undefined && !all.some(([other]) => other === id) ? id : k;
      Object.defineProperty(out, key, { value: x, enumerable: true, writable: true });
    }
    return out;
  };
  const page = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    const p = v as Rec;
    if (typeof p['leader'] !== 'string') return p;
    return {
      ...p,
      leader: refOfOld(undefined, p['leader'], idOf),
      members: (Array.isArray(p['members']) ? (p['members'] as Rec[]) : []).map((m) => ({
        ...m,
        player: refOfOld(undefined, m['player'], idOf),
      })),
    };
  };
  const withPages = (v: unknown): Rec => mapRec(v, (c) => ({ ...c, page: page(c['page']) }));
  const discoveries = recOf(state['discoveries']);
  const by = (v: unknown): Rec =>
    mapRec(v, (d) => {
      const b = d['by'];
      if (b === null || (typeof b === 'object' && !Object.hasOwn(b, 'name'))) return d;
      const old = recOf(b);
      return { ...d, by: refOfOld(old['id'], old['name'], idOf) };
    });
  const market = recOf(state['market']);
  const history = recOf(state['market_history']);
  const shop = recOf(state['shop']);
  return {
    ...state,
    owner: Object.hasOwn(owner, 'player')
      ? owner
      : { ...ownerRest, player: refOfOld(ownerId, ownerName, idOf) },
    players: mapRec(players, (p) => {
      const { name: _, ...rest } = p;
      return rest;
    }),
    bans: byId(state['bans']),
    ...(state['shop'] === undefined ? {} : { shop: { ...shop, bought: byId(shop['bought']) } }),
    ...(state['market'] === undefined
      ? {}
      : { market: { ...market, companies: withPages(market['companies']) } }),
    ...(state['market_history'] === undefined
      ? {}
      : { market_history: { ...history, gone: withPages(history['gone']) } }),
    ...(state['creations'] === undefined
      ? {}
      : {
          creations: mapRec(state['creations'], (c) => ({
            ...c,
            author: authorRef(c['author'], idOf),
            history: (Array.isArray(c['history']) ? (c['history'] as Rec[]) : []).map((h) => ({
              ...h,
              before: authorRef(h['before'], idOf),
            })),
          })),
        }),
    ...(state['discoveries'] === undefined
      ? {}
      : {
          discoveries: {
            ...discoveries,
            items: by(discoveries['items']),
            recipes: by(discoveries['recipes']),
          },
        }),
  };
}

/**
 * The state plugin's spec, its queries resolving a username through `people` when given; with the
 * node's `own` queries, if any.
 */
function specOf(
  people?: PeopleReader,
  own: Record<string, StateQuery<Kept>> = {}
): StateSpec<Kept> {
  return {
    id: LOREGAME_STATE,
    description:
      "The owner's state at @LoreGameBot: the inventory the turns gained, the accumulo, the players' bans, every player's turns, rest, accumulo, trainings, level and XP, the places and their pictures, the market and the shop",
    schema: stateSchema,
    initial: initialState() as Kept,
    consumes: CONSUMES,
    // The owner's readiness, the parser's events reduced by the shell (D141); and the facts this
    // state knows besides, folded in.
    readiness: LORE_READINESS,
    reduce: (state, event) => {
      const next = reduce(state, event) as Kept;
      const r = next['readiness'] as ReadinessState;
      const folded = foldReadiness(r, event);
      return folded === r ? next : { ...next, readiness: folded };
    },
    freshness,
    events: {
      banned: z
        .object({
          player: playerRefSchema
            .nullable()
            .describe('Who: their id, else their username; none for the owner not known'),
          until: z.string().nullable().describe('When the ban ends (ISO); none: not stated'),
          owner: z.boolean().describe('The player is the owner of the account'),
        })
        .describe("A player's ban, new or changed"),
      unbanned: z
        .object({
          player: playerRefSchema.nullable(),
          owner: z.boolean(),
          reason: z
            .enum(['lifted', 'expired'])
            .describe('Served again by the bot, or its end passed'),
        })
        .describe("A player's ban ended"),
      accumuloReady: z
        .object({
          count: z.number().describe('Turns we counted'),
          max: z.number().nullable().describe('Turns it needs, as the bot said'),
          via: z.enum(['turn', 'reading']).describe("A turn's line, or the bot's own counter"),
        })
        .describe('The bot said the accumulo is full: it can be used'),
      accumuloUsed: z
        .object({
          turns: z.number().describe('Turns counted since the last use'),
          exact: z.boolean().describe('The count was set by the bot, not only counted'),
        })
        .describe('The accumulo was used: the next /lore has no rest'),
      statsDrift: z
        .object({
          player: playerRefSchema,
          owner: z.boolean(),
          stat: z.string(),
          expected: z.unknown().describe('What the state held, exactly'),
          said: z.unknown().describe('What the profile said'),
        })
        .describe("A player's profile says otherwise of a stat the state held exactly"),
      accumuloDrift: z
        .object({
          kind: z.enum(['count', 'early', 'late', 'lapsed', 'not_ready', 'used_early']),
          counted: z.number(),
          said: z.number().nullable(),
          max: z.number(),
        })
        .describe("Our count and the bot's word disagree about the accumulo"),
      marketUpdated: z
        .object({
          via: z
            .enum(['update', 'forced'])
            .describe(
              "The bot's own update, or one out of turn (its developer's, or off schedule)"
            ),
          quotes: z
            .array(
              z.looseObject({
                id: z.string().describe("The company's id"),
                company: z.string().describe('Its name now'),
                value: z.number(),
                change: z.number(),
                pct: z.number(),
                direction: z.string(),
              })
            )
            .describe('Each company, its value now, and its change since the update before'),
          gone: z
            .array(z.object({ id: z.string(), company: z.string() }))
            .describe('The companies it no longer quotes: gone'),
        })
        .describe('The market was updated: every company quoted anew'),
      shopChanged: z
        .object({
          day: z.string().nullable().describe('The day it sells for, in Italy (YYYY-MM-DD)'),
          sagra: z.string().nullable().describe("The day's sagra; none on an ordinary day"),
          items: z
            .array(
              z.object({
                item: z.string(),
                rarity: z.string(),
                tags: z.array(z.string()),
                price: z.number(),
              })
            )
            .describe("The day's items"),
          new: z.array(z.string()).describe('Those never seen on sale before'),
        })
        .describe("The shop sells other items: a new day's, or the day's told otherwise"),
      discovery: itemDiscoverySchema
        .extend({
          kind: z.enum(['item', 'recipe']),
          name: z.string().describe("The item's exact name, or the recipe's (else its item's)"),
          via: itemDiscoverySchema.shape.via.optional().describe("An item's: how"),
          group: itemDiscoverySchema.shape.group
            .optional()
            .describe("An item's: its first ownership in a group chat, none if in a private one"),
          ...recipeDiscoverySchema
            .pick({ recipe: true, item: true, rarity: true, story: true })
            .partial()
            .describe("A recipe's: the recipe, the item it gave, its story").shape,
          maybe: z
            .array(z.string())
            .optional()
            .describe(
              "An item's: the older names it may be, renamed, while the owner has not said (`itemNames`, open): it may be no discovery, and itemNamesSettled or itemNamesAnswered tells; absent if none"
            ),
        })
        .describe(
          "A thing first turned up in the game: an item's first owner (its first drop, inventory sighting, craft, purchase or gift; `via` says which); a recipe's first craft. An item's first ownership in a group chat after one in a private chat is no new discovery"
        ),
      created: creationSchema
        .extend({
          id: z
            .string()
            .describe("Its id: the outcome's `<chat>/<message>`, else `<kind>:<name or text>`"),
        })
        .describe('A thing made by a generator, its author by reference (#20)'),
      creationAmended: creationSchema
        .extend({
          id: z
            .string()
            .describe("Its id: the outcome's `<chat>/<message>`, else `<kind>:<name or text>`"),
          before: playerRefSchema
            .nullable()
            .describe('The author until then; none for a creation it adds, or an author not known'),
          reason: z.string(),
        })
        .describe(
          "A creation's author amended (#20), or a creation never seen added with its author"
        ),
      itemsCatalogued: z
        .object({
          items: z.array(
            z.object({
              item: z.string(),
              rarity: z.string(),
              tags: z.array(z.string()),
              via: z
                .string()
                .describe(
                  'How: drop, level-up, inventory, gift, place, shop, generated, recipe, forwarded'
                ),
              seen: z
                .string()
                .nullable()
                .describe('When the game itself saw it: none for a forwarded one'),
            })
          ),
        })
        .describe('Items new to the catalogue'),
      itemNamesRaised: itemPairViewSchema.describe(
        "Two item names that look alike, of the same rarity: one item renamed, or two? The owner's to say (answerItemNames); they are two until then"
      ),
      itemNamesSettled: itemPairViewSchema.describe(
        "Two item names that look alike told apart by the game's own words (`evidence`): two items"
      ),
      itemNamesAnswered: itemPairViewSchema
        .extend({
          before: itemPairSchema.shape.status
            .nullable()
            .describe('Its status until then; none for a pair the answer made'),
        })
        .describe(
          "The owner's answer on two item names: `same`, every query answers the item under the new name from now on; `different` or `open`, each under its own"
        ),
      menuLookFound: lookFoundSchema.describe(
        "A complete look at the ingredient menu found something new: items it misses, names cut short that no item explains, pairs of names whose newer alone it lists. The owner's to answer (answerMissingItem, answerItemNames); nothing else changes"
      ),
      missingItemAnswered: missingItemSchema
        .extend({
          before: missingItemSchema.shape.status
            .nullable()
            .describe('Its status until then; none for one read back from the log alone'),
        })
        .describe(
          "The owner's answer on an item the ingredient menu misses: `removed`, offer it no more; `exists` or `open`, it may be offered"
        ),
      missingItemsAnswered: z
        .object({
          items: z.array(
            missingItemSchema.extend({
              before: missingItemSchema.shape.status.nullable().describe('Its status until then'),
            })
          ),
        })
        .describe(
          'Several answers of the owner’s given at once (answerMissingItems), each item as missingItemAnswered tells one: told once, and not one by one'
        ),
      missingItemFound: missingItemSchema
        .extend({
          found: z
            .enum(FOUND)
            .describe(
              'How: named, the bot states it; taken, its name is another item’s now (one made since, or stated of another rarity); label, a later look lists a name cut short that may be its own'
            ),
        })
        .describe(
          'An item missing is so no more, its `status` the one it had: if removed, it is no longer'
        ),
    },
    announce,
    migrations: [
      // 0.4.0 kept no bans: the section is added, empty.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const owner = (kept.state['owner'] ?? {}) as Record<string, unknown>;
        store.write('state', {
          ...kept,
          state: { ...kept.state, owner: { name: null, ...owner }, bans: kept.state['bans'] ?? {} },
        });
      },
      // 0.5.0 kept no accumulo: the section is added, with nothing known (the count starts now).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        store.write('state', {
          ...kept,
          state: { ...kept.state, accumulo: kept.state['accumulo'] ?? initialAccumulo() },
        });
      },
      // 0.9.0 kept no players: the section is added, empty (each is known from their next turn).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        store.write('state', {
          ...kept,
          state: { ...kept.state, players: kept.state['players'] ?? {} },
        });
      },
      // 0.16.0 kept no readiness: the section is added, nothing known yet (from the next event).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['readiness'] !== undefined) return;
        store.write('state', {
          ...kept,
          state: { ...kept.state, readiness: LORE_READINESS.initial() },
        });
      },
      // 0.18.0 kept no trainings: each player's is added, nothing known (from their next one).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [
                name,
                { training: initialTraining(), ...p },
              ])
            ),
          },
        });
      },
      // 0.19.0 kept no XP: each player's is added, nothing seen (from their next gain or level-up).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [name, { xp: initialXp(), ...p }])
            ),
          },
        });
      },
      // 0.22.0 kept no profiles, and XP without its total: each player's added, none known.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [
                name,
                {
                  profile: null,
                  ...p,
                  xp: { total: null, exact: false, ...(p['xp'] as object | undefined) },
                },
              ])
            ),
          },
        });
      },
      // 0.23.0 holds each player's stats now, seeded by their profile (its XP total moved into
      // them), and their mismatches: added, the XP's total and exactness dropped from `xp`.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        const migrated = Object.entries(players).map(([name, p]) => {
          const { total, exact, ...xp } = (p['xp'] ?? {}) as Record<string, unknown>;
          const profile = p['profile'] as Record<string, unknown> | null | undefined;
          const stats =
            profile === null || profile === undefined
              ? {}
              : statsOf(profile, String(profile['as_of']));
          if (typeof total === 'number' && Object.hasOwn(stats, 'xp'))
            stats['xp'] = {
              value: total,
              exact: exact === true,
              as_of: String(profile?.['as_of']),
            };
          return [name, { stats, stats_drift: [], ...p, xp }];
        });
        store.write('state', {
          ...kept,
          state: { ...kept.state, players: Object.fromEntries(migrated) },
        });
      },
      // 0.24.0 knows each player's gear: added, learnt from the equipment of their profile.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        const gearOf = (p: Record<string, unknown>): Record<string, unknown> => {
          const worn = (p['profile'] as { equipment?: Record<string, unknown> } | null)?.equipment;
          const gear: Record<string, unknown> = {};
          for (const [slot, w] of Object.entries(worn ?? {}))
            if (w !== null && typeof w === 'object' && 'item' in w)
              Object.defineProperty(gear, String((w as { item: unknown }).item), {
                value: { slot, level: (w as { level?: unknown }).level ?? null },
                enumerable: true,
                writable: true,
                configurable: true,
              });
          return gear;
        };
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [name, { gear: gearOf(p), ...p }])
            ),
          },
        });
      },
      // 0.26.0 keeps every player's inventory, and when one was listed whole: added, nothing known
      // of another player's, the owner's listed never.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        const inventory = (kept.state['inventory'] ?? { held: 0, items: {} }) as Record<
          string,
          unknown
        >;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            inventory: { listed: null, ...inventory },
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [
                name,
                { inventory: initialInventory(), listing: null, ...p },
              ])
            ),
          },
        });
      },
      // 0.27.0 keeps the game's places: added, none known.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['places'] !== undefined) return;
        store.write('state', { ...kept, state: { ...kept.state, places: {} } });
      },
      // 0.30.0 keeps each place's guardians asked (a condition, not an item): none known of those
      // kept; the next requirements told say.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const places = kept?.state?.['places'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || places === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            places: Object.fromEntries(
              Object.entries(places).map(([code, p]) => [code, { guardians: [], ...p }])
            ),
          },
        });
      },
      // 0.31.0 knows which guardians each player has, of those a place asks: added, none known.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const players = kept?.state?.['players'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || players === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([name, p]) => [name, { guardians: {}, ...p }])
            ),
          },
        });
      },
      // 0.32.0 knows a guardian asked is one made by anyone, not by the player [M]: the guardians
      // made kept by place, those each player was told folded in (one made if any was told so).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        const made: Record<string, boolean> = {};
        for (const p of Object.values(players))
          for (const [code, had] of Object.entries(
            (p['guardians'] ?? {}) as Record<string, boolean>
          ))
            Object.defineProperty(made, code, {
              value: had || (Object.hasOwn(made, code) && made[code] === true),
              enumerable: true,
              writable: true,
              configurable: true,
            });
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            guardians: { ...made, ...((kept.state['guardians'] ?? {}) as Record<string, boolean>) },
            players: Object.fromEntries(
              Object.entries(players).map(([name, { guardians: _, ...p }]) => [name, p])
            ),
          },
        });
      },
      // 0.34.0 holds /accumulo for no time: its unlock alone, the bot's line, says when. A hold kept
      // from before (a "not yet" for the turns lacking at 15 minutes each, the level gate's 6 hours)
      // is dropped.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const r = kept?.state?.['readiness'] as ReadinessState | undefined;
        if (kept?.state === undefined || r === undefined) return;
        const commands = { ...r.commands };
        const was = commands[ACCUMULO];
        if (was !== undefined) {
          const { readyAt: _, why: __, ...rest } = was;
          commands[ACCUMULO] = rest;
        }
        const { level: ___, ...holds } = r.holds;
        store.write('state', {
          ...kept,
          state: { ...kept.state, readiness: { ...r, commands, holds } },
        });
      },
      // 0.35.0 keeps the market, the companies and every player's investments: added, from the seed
      // its store holds if one was put there before it started (`market-seed`, the history the
      // exports tell: tools/market-seed), else none known.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const seed = store.read<{
          market?: unknown;
          market_history?: unknown;
          companies?: unknown;
          players?: Record<string, { investments?: unknown }>;
        }>('market-seed');
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        const invested = seed?.players ?? {};
        const at = new Date().toISOString();
        const all: Record<string, Record<string, unknown>> = { ...players };
        for (const name of Object.keys(invested))
          if (!Object.hasOwn(all, name))
            Object.defineProperty(all, name, {
              value: initialPlayer(at) as unknown as Record<string, unknown>,
              enumerable: true,
              writable: true,
              configurable: true,
            });
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            // As 0.35.0 kept it (by name), or a seed's (by id, 0.36.0's, with its history).
            market: kept.state['market'] ??
              seed?.market ?? {
                as_of: null,
                quotes: {},
                series: {},
                schedule: initialMarket().schedule,
              },
            ...(seed?.market_history === undefined ? {} : { market_history: seed.market_history }),
            companies: kept.state['companies'] ?? seed?.companies ?? {},
            players: Object.fromEntries(
              Object.entries(all).map(([name, p]) => [
                name,
                {
                  investments: Object.hasOwn(invested, name)
                    ? (invested[name]?.investments ?? {})
                    : {},
                  ...p,
                },
              ])
            ),
          },
        });
      },
      // 0.36.0 keeps the companies by id, their renames followed, those gone apart with their history
      // (`market_history`), their pages within: a market kept by name is replayed so, and each
      // player's investments named by the company's id.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const { companies: pages, ...rest } = kept.state as {
          companies?: Record<string, CompanyPage>;
          market?: {
            as_of: string | null;
            quotes?: unknown;
            series?: Record<string, Point[]>;
            schedule: unknown;
          };
          players?: Record<string, { investments?: Record<string, unknown> }>;
        } & Record<string, unknown>;
        const market = rest.market;
        if (market === undefined || market.quotes === undefined) {
          store.write('state', {
            ...kept,
            state: { market_history: { series: {}, gone: {} }, ...rest },
          });
          return;
        }
        let c = companiesFromNames(market.series ?? {}, pages ?? {});
        const at = market.as_of ?? new Date().toISOString();
        const players = Object.fromEntries(
          Object.entries(rest.players ?? {}).map(([name, p]) => {
            const investments: Record<string, unknown> = {};
            for (const [company, x] of Object.entries(p.investments ?? {})) {
              const made = idOf(c, company, at);
              c = made.companies;
              Object.defineProperty(investments, made.id, {
                value: x,
                enumerable: true,
                writable: true,
                configurable: true,
              });
            }
            return [name, { ...p, investments }];
          })
        );
        store.write('state', {
          ...kept,
          state: {
            ...rest,
            players,
            market: { as_of: market.as_of, companies: c.companies, schedule: market.schedule },
            market_history: { series: c.series, gone: c.gone },
          },
        });
      },
      // 0.37.0 keeps a company gone with its history, out of the series of those there are, and
      // forgets it two weeks after its newest value.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const market = kept?.state?.['market'] as { as_of: string | null } | undefined;
        const history = kept?.state?.['market_history'] as
          | { series: Record<string, Point[]>; gone: Record<string, Record<string, unknown>> }
          | undefined;
        if (kept?.state === undefined || history === undefined) return;
        const series = { ...history.series };
        const gone: Record<string, Gone> = {};
        for (const [id, g] of Object.entries(history.gone)) {
          Object.defineProperty(gone, id, {
            value: { points: Object.hasOwn(series, id) ? series[id] : [], ...g },
            enumerable: true,
            writable: true,
            configurable: true,
          });
          delete series[id];
        }
        const c =
          market?.as_of == null
            ? { gone }
            : purged({ companies: {}, gone, series: {} }, market.as_of);
        store.write('state', {
          ...kept,
          state: { ...kept.state, market_history: { series, gone: c.gone } },
        });
      },
      // 0.38.0 keeps the shop: added, nothing known (from the next listing).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['shop'] !== undefined) return;
        store.write('state', { ...kept, state: { ...kept.state, shop: initialShop() } });
      },
      // 0.39.0 keeps a catalogue of every item seen: seeded from the items the state holds (every
      // inventory, the places, the shop's history).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['catalogue'] !== undefined) return;
        const s = { ...initialState(), ...kept.state } as LoreState;
        store.write('state', {
          ...kept,
          state: { ...kept.state, catalogue: catalogueOf(s, new Date().toISOString()) },
        });
      },
      // 0.44.0 keeps the recipes, the game's and each player's: added, none known (from the next
      // list or answer).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['recipes'] !== undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        const migrated = Object.entries(players).map(([name, p]) => [
          name,
          { ...p, recipes: p['recipes'] ?? {} },
        ]);
        store.write('state', {
          ...kept,
          state: { ...kept.state, players: Object.fromEntries(migrated), recipes: {} },
        });
      },
      // 0.45.0 keeps each place's pictures: added, none known (from its next sight, or a seed).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const places = kept?.state?.['places'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || places === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            places: Object.fromEntries(
              Object.entries(places).map(([code, p]) => [code, { ...p, media: p['media'] ?? [] }])
            ),
          },
        });
      },
      // 0.46.0 keeps when each place's requirements were told, apart from its exits: those it holds
      // as of its latest change, a place none were told of none (a seed's then taken).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const places = kept?.state?.['places'] as
          Record<string, Record<string, unknown>> | undefined;
        if (kept?.state === undefined || places === undefined) return;
        const told = (p: Record<string, unknown>): boolean =>
          (p['level'] ?? null) !== null ||
          ((p['items'] as unknown[] | undefined) ?? []).length > 0 ||
          ((p['guardians'] as unknown[] | undefined) ?? []).length > 0;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            places: Object.fromEntries(
              Object.entries(places).map(([code, p]) => [
                code,
                {
                  ...p,
                  requirements_as_of: p['requirements_as_of'] ?? (told(p) ? p['as_of'] : null),
                },
              ])
            ),
          },
        });
      },
      // 0.50.0 keeps the bot's health: added, answering as far as it knows.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined || kept.state['health'] !== undefined) return;
        store.write('state', { ...kept, state: { ...kept.state, health: initialHealth() } });
      },
      // 0.50.1 tells no `slow` (0.50.0's, a probe's answer in private): a health kept so is up.
      // Never drop it: a store it ran on is at its version, and a store newer than the migrations
      // fails to load (0.50.1 dropped it once, and the live state failed; 0.50.2 restored it).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        const health = kept?.state?.['health'] as Record<string, unknown> | undefined;
        if (kept?.state === undefined || health?.['state'] !== 'slow') return;
        store.write('state', {
          ...kept,
          state: { ...kept.state, health: { ...health, state: 'up' } },
        });
      },
      // 0.56.0 keeps people by their stable id (#17): each player kept so far is kept by username,
      // its `name`, until an event links it to an id (a lazy re-key); the owner's id, none known.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const owner = (kept.state['owner'] ?? {}) as Record<string, unknown>;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            owner: { id: null, ...owner },
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => [key, { name: key, ...p }])
            ),
          },
        });
      },
      // 0.57.0 keeps each player's high-water mark (#18): none yet, nothing seen; the season's start
      // none, until the node's config gives it.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            season: kept.state['season'] ?? { since: null },
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => [
                key,
                { high_water: null, steps_seen: {}, ...p },
              ])
            ),
          },
        });
      },
      // 0.58.0 keeps when each step was first seen too (#19): one kept by 0.57.0 was first seen when
      // last, as far as it knows.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => {
                const seen = (p['steps_seen'] ?? {}) as Record<string, unknown>;
                const steps = Object.fromEntries(
                  Object.entries(seen).map(([code, at]) => [
                    code,
                    typeof at === 'string' ? { first: at, last: at } : at,
                  ])
                );
                return [key, { ...p, steps_seen: steps }];
              })
            ),
          },
        });
      },
      // 0.59.0 keeps who created what (#20): the section is added, empty (a seed of the exports fills
      // it).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        store.write('state', {
          ...kept,
          state: { ...kept.state, creations: kept.state['creations'] ?? {} },
        });
      },
      // 0.61.0 keeps who discovered what (#22): the section is added, empty (a rebuild from the
      // exports fills it).
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            discoveries: kept.state['discoveries'] ?? { items: {}, recipes: {} },
          },
        });
      },
      // 0.62.2 keeps no sighting before the season's start (#25): a step's span across it, a sighting
      // of the season before merged with this one's, is kept from its last; one before it, dropped.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const since =
          (kept.state['season'] as { since?: string | null } | undefined)?.since ?? null;
        const players = (kept.state['players'] ?? {}) as Record<string, Player>;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => {
                const steps_seen = seenThisSeason(p.steps_seen, since);
                return [key, { ...p, steps_seen, high_water: highWaterOf(steps_seen, since) }];
              })
            ),
          },
        });
      },
      // 0.63.0 discovers an item by its first owner, a purchase and a gift included: each item an
      // inventory holds this season is found by its holder when the state last set it, unless found
      // earlier (`ownedFound`). A migration, not a rebuild (a new `reducerVersion`): the log alone
      // would lose what the exports' history and the seeds gave; a history taken again rebuilds it
      // exactly. Nothing announced: a migration publishes nothing.
      (store: Store) => {
        const kept = store.read<{ state?: Partial<LoreState> }>('state');
        const s = kept?.state;
        if (
          s?.discoveries === undefined ||
          s.inventory === undefined ||
          s.players === undefined ||
          s.season === undefined
        )
          return;
        const discoveries = ownedFound(s as LoreState);
        if (discoveries === s.discoveries) return;
        store.write('state', { ...kept, state: { ...s, discoveries } });
      },
      // 0.64.0 takes a reset of the game as the season's start (#28): the season is not stale, no
      // reset having been seen yet.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const season = (kept.state['season'] ?? { since: null }) as Record<string, unknown>;
        store.write('state', {
          ...kept,
          state: { ...kept.state, season: { ...season, stale: false } },
        });
      },
      // 0.66.0 follows each player's /genera… flow (#27): none open, the owner's nor anyone's, until
      // the parser tells one. A migration, not a rebuild: no event of the log before it is a flow's.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>('state');
        if (kept?.state === undefined) return;
        const owner = (kept.state['owner'] ?? {}) as Record<string, unknown>;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        store.write('state', {
          ...kept,
          state: {
            ...kept.state,
            owner: { ...owner, flow: owner['flow'] ?? null },
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => [key, { ...p, flow: p['flow'] ?? null }])
            ),
          },
        });
      },
      // 0.67.0 names every player by reference (src/player-ref.ts): an id alone where the state
      // knows it, else the username alone; never both. The state kept before a rebuild and a
      // creations seed waiting are translated as the state is.
      (store: Store) => {
        for (const doc of [STATE_DOC, BEFORE_HISTORY]) {
          const kept = store.read<{ state?: Record<string, unknown> }>(doc);
          if (kept?.state !== undefined)
            store.write(doc, { ...kept, state: withPlayerRefs(kept.state) });
        }
        const seed = store.read<{ creations?: unknown }>(CREATIONS_SEED);
        if (Array.isArray(seed?.creations))
          store.write(CREATIONS_SEED, {
            ...seed,
            creations: (seed.creations as Record<string, unknown>[]).map((c) => ({
              ...c,
              author: authorRef(c['author'], () => undefined),
            })),
          });
      },
      // 0.68.0 keeps the guardians (#31): each seen made or fought, by name, with its pictures.
      // Added empty, and the next start reads the event log once for the fights and the guardians
      // made in it (`BESTIARY_BACKFILL`), which a migration cannot: a rebuild (a new
      // `reducerVersion`) would lose what the exports' history gave the rest of the state.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        store.write(STATE_DOC, {
          ...kept,
          state: { ...kept.state, bestiary: kept.state['bestiary'] ?? {} },
        });
        store.write(BESTIARY_BACKFILL, { from: 'the migration to game-bots 0.68.0' });
      },
      // 0.69.0 keeps each player's profile picture (#31): none known, until a profile of theirs.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        const players = (kept.state['players'] ?? {}) as Record<string, Record<string, unknown>>;
        store.write(STATE_DOC, {
          ...kept,
          state: {
            ...kept.state,
            players: Object.fromEntries(
              Object.entries(players).map(([key, p]) => [
                key,
                { ...p, picture: p['picture'] ?? null },
              ])
            ),
          },
        });
      },
      // 0.70.0 keeps the pictures of the items made usable (#33): none known, until the next use.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        store.write(STATE_DOC, {
          ...kept,
          state: { ...kept.state, item_pictures: kept.state['item_pictures'] ?? {} },
        });
      },
      // 0.75.0 keeps when the game itself first saw each catalogued item (`seen`): an entry kept
      // without it is given it from what the state holds (`catalogueSeen`), its `first` unless
      // forwarded; a forwarded one, the earliest time the state names it elsewhere, else none. A
      // migration, not a rebuild (a new `reducerVersion`): the log alone would lose what the
      // exports' history gave. The state kept before a rebuild is given it as the state is.
      (store: Store) => {
        for (const doc of [STATE_DOC, BEFORE_HISTORY]) {
          const kept = store.read<{ state?: Partial<LoreState> }>(doc);
          if (kept?.state?.catalogue === undefined) continue;
          store.write(doc, {
            ...kept,
            state: { ...kept.state, catalogue: catalogueSeen(kept.state) },
          });
        }
      },
      // 0.76.0 keeps each item's first ownership in a group chat (`group`): a discovery kept
      // without it is given it from what the state holds (`groupFound`), itself if it happened in a
      // group; else the earliest group ownership the state keeps with its chat, else none. A
      // migration, not a rebuild (a new `reducerVersion`): the log alone would lose what the
      // exports' history gave. The state kept before a rebuild is given it as the state is.
      (store: Store) => {
        for (const doc of [STATE_DOC, BEFORE_HISTORY]) {
          const kept = store.read<{ state?: Partial<LoreState> }>(doc);
          if (kept?.state?.discoveries === undefined) continue;
          store.write(doc, {
            ...kept,
            state: { ...kept.state, discoveries: groupFound(kept.state) },
          });
        }
      },
      // 0.82.0 knows the bot accounts the game names, none of them a player: none known, until
      // the start's sweep (`sweepBots`) or a live event names one the people directory knows.
      (store: Store) => {
        const kept = store.read<{ state?: Record<string, unknown> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        store.write(STATE_DOC, {
          ...kept,
          state: { ...kept.state, bots: kept.state['bots'] ?? {} },
        });
      },
      // 0.84.0 keeps a recipe's ingredients as items alone, one of each: the count kept with each
      // before (`qty`, 1 or none) is dropped. A migration, not a rebuild (a new `reducerVersion`):
      // the log alone would lose what the exports' history gave. The state kept before a rebuild is
      // changed as the state is.
      (store: Store) => {
        for (const doc of [STATE_DOC, BEFORE_HISTORY]) {
          const kept = store.read<{ state?: Partial<LoreState> }>(doc);
          if (kept?.state?.recipes === undefined) continue;
          store.write(doc, {
            ...kept,
            state: {
              ...kept.state,
              recipes: Object.fromEntries(
                Object.entries(kept.state.recipes).map(([name, r]) => [
                  name,
                  {
                    ...r,
                    ingredients: r.ingredients.map(({ item, rarity, tags }) => ({
                      item,
                      rarity,
                      tags,
                    })),
                  },
                ])
              ),
            },
          });
        }
      },
      // 0.85.0 keeps what a creation tells of its recipe, its equipment and its guardian's place: a
      // state kept without them has them filled from the event log at the next start
      // (`CREATIONS_BACKFILL`), which a migration cannot read; a rebuild (a new `reducerVersion`)
      // would lose what the exports' history gave.
      (store: Store) => {
        if (store.read<{ state?: unknown }>(STATE_DOC)?.state === undefined) return;
        store.write(CREATIONS_BACKFILL, { from: 'the migration to game-bots 0.85.0' });
      },
      // 0.86.0 keeps every story's picture and what every item made usable holds: a story kept
      // without a picture has its outcome's asked for (`unknown`, src/media.ts), a content known has
      // its file wanted (src/contents.ts), and the messages that held the others are filled from the
      // event log at the next start, as 0.85.0's facts are (`CREATIONS_BACKFILL`).
      (store: Store) => {
        const kept = store.read<{ state?: Partial<LoreState> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        const creations = Object.fromEntries(
          Object.entries(kept.state.creations ?? {}).map(([id, c]) => {
            const { chat, message, at } = c;
            if (c.kind === 'utility') return [id, { ...savedAtFirst(c.content), ...c }];
            if (c.kind !== 'story' || c.media !== undefined || chat === null || message === null)
              return [id, c];
            const source = { chat, message, via: 'creation' as const, at };
            return [id, { ...c, media: [{ id: null, kind: 'unknown' as const, source }] }];
          })
        );
        store.write(STATE_DOC, { ...kept, state: { ...kept.state, creations } });
        store.write(CREATIONS_BACKFILL, { from: 'the migration to game-bots 0.86.0' });
      },
      // 0.86.1 looks for the content of an item made usable that is of another kind than its
      // confirmation names (`doubted`, src/creations.ts): each such one is marked, to look for at
      // the next start.
      (store: Store) => {
        const kept = store.read<{ state?: Partial<LoreState> }>(STATE_DOC);
        if (kept?.state === undefined) return;
        const creations = Object.fromEntries(
          Object.entries(kept.state.creations ?? {}).map(([id, c]) => [id, doubted(c)])
        );
        store.write(STATE_DOC, { ...kept, state: { ...kept.state, creations } });
      },
      // 0.87.0 asks which item names that look alike are one item's: the pairs of the catalogue kept
      // are raised, none linked, and what the event log tells of them is read at the next start
      // (`NAMES_BACKFILL`), which a migration cannot; a rebuild (a new `reducerVersion`) would lose
      // what the exports' history gave. The state kept before a rebuild is given them as the state is.
      (store: Store) => {
        const at = new Date().toISOString();
        for (const doc of [STATE_DOC, BEFORE_HISTORY]) {
          const kept = store.read<{ state?: Partial<LoreState> }>(doc);
          if (kept?.state === undefined) continue;
          const names = namesOf({ ...initialState(), ...kept.state }, at);
          store.write(doc, { ...kept, state: { ...kept.state, names, last_seen: {} } });
          if (doc === STATE_DOC)
            store.write(NAMES_BACKFILL, { from: 'the migration to game-bots 0.87.0' });
        }
      },
    ],
    queries: { ...resolving(underCurrentNames(QUERIES), people), ...own },
  };
}

const base = statePlugin<Kept>(specOf());

/** Its node's config: the state plugin's, with the pins the owner wants first by default. */
type Config = z.ZodObject<{ pin: z.ZodDefault<z.ZodArray> }>;
const config = (base.manifest.config as Config).extend({
  pin: (base.manifest.config as Config).shape.pin
    .unwrap()
    .default(PINS)
    .describe(
      'Paths of the state (dotted: inventory.held) drawn first in its panel; the first two make the line on its card'
    ),
});

/** The ids an event names by reference: its player, a gift's receiver, a company's leader, members. */
export function idsIn(e: { [k: string]: unknown }): string[] {
  const idOf = (v: unknown): string[] => {
    const id = (v as { id?: unknown } | null | undefined)?.id;
    return typeof id === 'string' ? [id] : [];
  };
  const members = Array.isArray(e['members']) ? (e['members'] as { player?: unknown }[]) : [];
  return [
    ...idOf(e['player']),
    ...idOf(e['to']),
    ...idOf(e['leader']),
    ...members.flatMap((m) => idOf(m.player)),
  ];
}

/** The people an event names as a player, its own or a gift's receiver: each id, else username. */
export function namesIn(e: { [k: string]: unknown }): string[] {
  return ['player', 'to'].flatMap((field) => {
    const r = e[field] as { id?: unknown; username?: unknown } | null | undefined;
    const name = r?.id ?? r?.username;
    return typeof name === 'string' && name !== '' ? [name] : [];
  });
}
/**
 * The uses of a rebuild's history the owner was told of (#35), each `<chat>/<answer>`: none is told
 * again by a later rebuild.
 */
export const USES_TOLD = 'past-uses-told';
/** Its input to the account's `photo` (MegaBotTron1999's D151): optional, its edge the leave. */
export const PHOTO_INPUT = 'photo';
/**
 * The document the migration to 0.68.0 leaves (#31): the next start reads the event log once for
 * the guardians fought and made in it, fetches the picture of each that has none, then removes it.
 */
export const BESTIARY_BACKFILL = 'bestiary-backfill';
/**
 * The document the migrations to 0.85.0 and 0.86.0 leave: the next start reads the event log once
 * for what the creations in it tell that the state lacks (src/backfill.ts), then removes it.
 */
export const CREATIONS_BACKFILL = 'creations-backfill';
/** What the owner was told of the creations at risk (src/at-risk.ts), and what waits to be. */
export const RISKS = 'risks';
/**
 * The creations without an author, or the recipes without what they give, looked for in the event log
 * and not found (`<chat>/<message>`), by the templates of `TEMPLATES`: not looked for again.
 */
export const AUTHORS_SOUGHT = 'authors-sought';
/** Raised when the templates read a confirmation they did not: every creation is looked for again. */
const TEMPLATES = 1;
/**
 * The document the migration to 0.87.0 leaves: the next start reads the event log once for what it
 * tells of the item names (`namesInLog`), then removes it.
 */
export const NAMES_BACKFILL = 'names-backfill';
/** That the event log was read for what the looks kept without it listed: not read again. */
export const MENUS_READ = 'menus-read';
/** The pairs of item names the owner was told of, each its two names: none is told again. */
export const NAMES_TOLD = 'names-told';
/** What the owner was told of the complete looks at the ingredient menu: none of it told again. */
export const LOOKS_TOLD = 'looks-told';
/** How many of those are remembered, the oldest forgotten first. */
const LOOKS_TOLD_MAX = 2000;
/**
 * The document a seed of the exports is put in (tools/media-seed): the places' pictures and their
 * requirements, taken at the next start.
 */
export const MEDIA_SEED = 'media-seed';
/**
 * The document a seed of the players' sightings from the exports is put in (#19,
 * tools/sightings-seed): taken at the next start, then removed. Its own, apart from the pictures'.
 */
export const SIGHTINGS_SEED = 'sightings-seed';
/**
 * The document a seed of the creations of the exports is put in (#20, tools/creations-seed): taken
 * at the next start, then removed. Its own, apart from the others.
 */
export const CREATIONS_SEED = 'creations-seed';

/** What a creations seed holds (#20): each creation, its author by their id. */
export const creationsSeedSchema = z.object({
  creations: z.array(
    creationSchema.pick({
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
    })
  ),
  /** The creations kept that were told wrong, each as the messages tell it. */
  corrections: z.array(correctionSchema).optional(),
});

/** What `actions.amendCreation` takes (#20): which creation, its author, and why. */
export const amendInput = z
  .object({
    id: z.string().optional().describe("The creation's id, as `state.creations` gives it"),
    kind: z.enum(CREATION_KINDS).optional().describe('Else its kind…'),
    name: z.string().optional().describe('…and its exact name'),
    text: z.string().optional().describe("…or a story's exact text"),
    player: playerRefSchema.describe(
      'The author: their Telegram id, else their username (src/player-ref.ts); never both'
    ),
    reason: z.string().min(1).describe('Why: the proof checked, or the owner’s correction'),
    made: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'not a time')
      .optional()
      .describe('When it was made (ISO), for a creation not seen; when amended, without'),
  })
  .refine((a) => a.id !== undefined || (a.kind !== undefined && (a.name ?? a.text) !== undefined), {
    message: 'names no creation: an id, or a kind and a name or text',
  });
export type AmendInput = z.infer<typeof amendInput>;
/** What it answers: the creation's id, or why not. */
const amendOutput = z.union([
  z.object({ ok: z.literal(true), id: z.string() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** What `actions.catalogueForwarded` takes: an item a creation message forwarded to a bot names. */
export const forwardedInput = z.object({
  item: z.string().min(1).describe("The item's exact name, as the creation message gives it"),
  rarity: z.string().min(1).describe('Its rarity, as the message tells it'),
  at: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'not a time')
    .describe("The message's original time (ISO)"),
});
export type ForwardedInput = z.infer<typeof forwardedInput>;
/** What it answers: whether it added the item (not if the catalogue lists it already), or why not. */
const forwardedOutput = z.union([
  z.object({ ok: z.literal(true), added: z.boolean() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** What `actions.answerItemNames` answers: the pair as it is now, or why the answer is refused. */
const namesAnsweredOutput = z.union([
  z.object({ ok: z.literal(true), pair: itemPairViewSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** What `actions.answerMissingItem` answers: the item as it is now, or why the answer is refused. */
const missingAnsweredOutput = z.union([
  z.object({ ok: z.literal(true), item: missingItemSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);
/** What `actions.answerMissingItems` answers: the items answered as asked, and each other's why not. */
const missingItemsAnsweredOutput = z.union([
  z.object({
    ok: z.literal(true),
    answered: z.array(z.string()).describe('The items that have the answer given now'),
    refused: z.array(z.object({ item: z.string(), error: z.string() })),
  }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/**
 * What `actions.bestiaryForwarded` takes: a guardian a creation message forwarded to a bot names,
 * and that message's photo, the core's `Media` (D153): its bytes and type, an image.
 */
export const guardianForwardedInput = z.object({
  name: z
    .string()
    .min(1)
    .describe("The guardian's exact name, emoji and all, as the creation message gives it"),
  level: z
    .string()
    .regex(/^L\d+$/u, 'not a level (L<n>)')
    .describe('Its level, L<n>, as the message tells it'),
  at: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'not a time')
    .describe("The message's original time (ISO)"),
  picture: mediaField({ kinds: ['image'] })
    .describe("The message's photo, the guardian's picture: its bytes and type")
    .optional(),
});
export type GuardianForwardedInput = z.infer<typeof guardianForwardedInput>;
/**
 * What it answers: whether it added the guardian (not if the bestiary knows it already), and
 * whether it kept the picture as the guardian's (not if it has one already, or none was given);
 * or why not.
 */
const guardianForwardedOutput = z.union([
  z.object({ ok: z.literal(true), added: z.boolean(), pictured: z.boolean() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** The node's own facts in its log, by their record's type: the reducer's event each is read as. */
const OWN_FACTS: Readonly<Record<string, string>> = {
  [FORWARDED_RECORD]: FORWARDED_EVENT,
  [GUARDIAN_FORWARDED_RECORD]: GUARDIAN_FORWARDED_EVENT,
  [BOT_RECORD]: BOT_EVENT,
  [CORRECTED_RECORD]: CORRECTED_EVENT,
  [NAMES_RECORD]: NAMES_EVENT,
  [MISSING_RECORD]: MISSING_EVENT,
};

/**
 * What a seed holds: each place's pictures, and each picture's bytes (base64), by id; and each
 * place's requirements as last told in the exports (`as_of`), if any (0.46.0's seeds).
 */
/** What a sightings seed holds (#19): the owner's id, and each player's steps by their id. */
export const sightingsSeedSchema = z.object({
  owner: z.string().nullable(),
  players: z.record(
    z.string(),
    z.object({
      name: z.string().nullable().describe('Their display name in the exports, for a reader'),
      steps: z.record(z.string(), z.object({ first: z.string(), last: z.string() })),
    })
  ),
});

const seedSchema = z.object({
  places: z.record(z.string(), z.object({ name: z.string(), media: z.array(mediaEntrySchema) })),
  files: z.record(z.string(), z.string()),
  requirements: z
    .record(
      z.string(),
      z.object({
        name: z.string(),
        level: z.number().nullable(),
        items: stateSchema.shape.places.valueType.shape.items,
        guardians: z.array(z.string()),
        as_of: z.iso.datetime(),
      })
    )
    .optional(),
});
export type MediaSeed = z.infer<typeof seedSchema>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * How long a failed fetch of a picture waits before each retry (#32): five retries, bounded so that
 * a fault that lasts cannot keep the queue busy; after the last, the picture waits for its next
 * sight.
 */
export const PICTURE_RETRIES: readonly number[] = [
  60_000,
  10 * 60_000,
  60 * 60_000,
  6 * 60 * 60_000,
  24 * 60 * 60_000,
];

/** The account's `photo` and `file`, as its input gives them; `file` none of one that offers none. */
interface Photos {
  actions: { photo: FetchPhoto; file?: FetchFile };
}

/** What a content asked for came to: what to keep of it, and whether to ask again, and when. */
interface Asked {
  saved: Saved;
  /** Asked again after its retry's delay, or this long (ms) if longer. */
  again?: number;
}

/** The season's start a kept state document holds (ISO), none if none. */
function heldStartOf(doc: unknown): string | null {
  const season = (doc as { state?: { season?: { since?: unknown } } } | undefined)?.state?.season;
  const since = season?.since;
  return typeof since === 'string' && !Number.isNaN(Date.parse(since)) ? since : null;
}

/** The latest of season starts (ISO), none if none is given. */
function latestOf(...starts: (string | null)[]): string | null {
  let out: string | null = null;
  for (const s of starts)
    if (s !== null && (out === null || Date.parse(s) > Date.parse(out)))
      out = new Date(Date.parse(s)).toISOString();
  return out;
}

/**
 * What the owner is told of a reset seen (#28): when, that the state still holds the season before
 * it, and how to recover.
 */
export const staleText = (at: string): string =>
  `A reset of the game was seen at ${at}: the state still holds the season before it. To recover, backfill from exports that include the reset (tools/lore-history), then clear this node's stop.`;

/** The history in a node's store (#21), if one fits; one that does not is left, with why. */
function historyIn(ctx: PluginContext): History | undefined {
  const kept = ctx.store.read(HISTORY);
  if (kept === undefined) return undefined;
  const r = historySchema.safeParse(kept);
  if (!r.success) {
    ctx.log.warn(`${HISTORY} not taken: ${r.error.issues[0]?.message ?? '?'}`);
    return undefined;
  }
  return r.data;
}

/**
 * The state's pictures, around the shell's state (`base`): it hears the parser's events as the
 * state does, and, once the state has applied one that shows an entity still wanting its picture
 * (src/media.ts's `sightOf`, `wantsPicture`), fetches it through `photo`, one at a time, keeps its
 * bytes in the files, and hands the entry to the state's reducer as a `loregame.media` event, never
 * published. Live alone: the catch-up from the event log fetches nothing (a message may be gone).
 */
async function create(ctx: PluginContext): Promise<Instance> {
  /** The state's own handler of the parser's events, which applies one. */
  let deliver: EventHandler | undefined;
  let live = false;
  /** The entities whose picture is being fetched, each `<entity>:<key>`. */
  const fetching = new Set<string>();
  let queue: Promise<void> = Promise.resolve();
  /** The retries due of the fetches that failed (#32), by the same tags: in memory alone. */
  const retries = new Map<string, TimerHandle>();
  /** The ids identified this run (`identify`): each once its username is known. */
  const identified = new Set<string>();
  /**
   * The `loregame.identified` facts an event brings (game-bots 0.67.0): for each id it names whose
   * username the people directory knows, once a run, so that a record the state keeps by that
   * username alone is kept by the id instead, before the event is applied.
   */
  const identify = (e: { type: string; t: number; [k: string]: unknown }): BusEvent[] => {
    const out: BusEvent[] = [];
    for (const id of idsIn(e)) {
      if (identified.has(id)) continue;
      const username = ctx.people.person(id)?.username;
      if (username === undefined || username === '') continue;
      identified.add(id);
      out.push({ type: IDENTIFIED_EVENT, t: e.t, id, username });
    }
    return out;
  };
  /**
   * The bots among `names` (ids, or usernames) as the people directory knows them, each one the
   * state does not know by that name yet: written to the node's own log as a dated fact, so that a
   * rebuild keeps it, and handed to the reducer, which drops what it kept of them as a player. How
   * many.
   */
  const learnBots = (names: Iterable<string>): number => {
    let n = 0;
    for (const who of names) {
      const p = ctx.people.person(who);
      if (p?.bot !== true) continue;
      const kept = (reads['get']?.({ path: 'bots' }) ?? {}) as LoreState['bots'];
      const was = Object.hasOwn(kept, p.id) ? kept[p.id]?.usernames : undefined;
      const usernames = [...(isId(who) ? [] : [who]), ...(p.username ? [p.username] : [])].filter(
        (u, i, all) => all.findIndex((v) => v.toLowerCase() === u.toLowerCase()) === i
      );
      if (
        was !== undefined &&
        usernames.every((u) => was.some((v) => v.toLowerCase() === u.toLowerCase()))
      )
        continue;
      const fact = { id: p.id, usernames };
      ctx.record(BOT_RECORD, fact);
      deliver?.({ type: BOT_EVENT, t: ctx.clock.now(), ...fact }, undefined);
      n += 1;
    }
    return n;
  };
  const bus = Object.create(ctx.bus, {
    subscribe: {
      value: (pattern: string, handler: EventHandler) => {
        if (pattern === LOREGAME_PARSER) deliver = handler;
        return ctx.bus.subscribe(pattern, (e, at) => {
          if (pattern === LOREGAME_PARSER) for (const x of identify(e)) handler(x, undefined);
          // A bot it names, learned live before it is applied: it makes no player.
          if (live && pattern === LOREGAME_PARSER) learnBots(namesIn(e));
          handler(e, at);
          if (!live) return;
          tellNames();
          tellLook(e);
          atRisk(e);
          sight(e);
          // A reset seen live, not played back, that left the state stale: stopped (#28).
          if (e.type === RESET_EVENT && e['playback'] !== true) staleStop();
        });
      },
    },
  }) as PluginContext['bus'];
  // A history in its store (#21): the state starts empty, and its catch-up reads the history with
  // the whole log; the state before is kept, for what no message tells.
  const history = historyIn(ctx);
  const was = history === undefined ? undefined : ctx.store.read<{ state?: unknown }>(STATE_DOC);
  if (history !== undefined) {
    if (was !== undefined) ctx.store.write(BEFORE_HISTORY, was);
    ctx.store.remove(STATE_DOC);
  }
  let merging = history;
  /** The uses (`<chat>/<answer>`) the live log holds, as a rebuild reads it (#35). */
  const liveUses = new Set<string>();
  /**
   * A rebuild's season start (#28): the later of the history's (its latest reset) and the one the
   * state before held. Every event before it, of the history and of the log, is dropped, so the
   * state accumulates again from the reset.
   */
  const start = history === undefined ? null : latestOf(history.since, heldStartOf(was));
  /** How many events before the start a rebuild dropped, of the history and of the log. */
  const dropped = { history: 0, log: 0 };
  /**
   * A rebuild's read of the whole log: its season's start, first, so that no sighting before it is
   * ever merged into one of this season's (#25), and the reset at it leaves the state not stale.
   */
  const seasonFirst = (cursor: LogCursor): LogTail['entries'] => {
    if (start === null || Object.keys(cursor).length > 0) return [];
    const entry = { type: SEASON_EVENT, t: ctx.clock.now(), since: start };
    return [{ entry, at: undefined }] as unknown as LogTail['entries'];
  };
  /** A catch-up's entries, each preceded by the identities it brings (`identify`): no log place. */
  const identifying = (entries: LogTail['entries']): LogTail['entries'] =>
    entries.flatMap((x) => [
      ...identify(x.entry).map((entry) => ({ entry, at: undefined })),
      x,
    ]) as unknown as LogTail['entries'];
  /**
   * The log's entries with the node's own facts, the forwarded creations: an item's
   * (`FORWARDED_RECORD`) handed to the reducer as `FORWARDED_EVENT`, a guardian's
   * (`GUARDIAN_FORWARDED_RECORD`) as `GUARDIAN_FORWARDED_EVENT`, each at its place in the log; and
   * the bots', the corrections' and the answers' on item names (`OWN_FACTS`).
   */
  const withOwnFacts = (cursor: LogCursor, types: readonly string[] | undefined): LogTail => {
    const tail = ctx.events.after(
      cursor,
      types === undefined ? undefined : { types: [...types, ...Object.keys(OWN_FACTS)] }
    );
    const entries = tail.entries.map((x) => {
      const type = Object.hasOwn(OWN_FACTS, x.entry.type) ? OWN_FACTS[x.entry.type] : undefined;
      return type === undefined ? x : { ...x, entry: { ...x.entry, type } };
    }) as LogTail['entries'];
    return { ...tail, entries };
  };
  const events = Object.create(ctx.events, {
    after: {
      value: (cursor: LogCursor, options?: { types?: readonly string[] }): LogTail => {
        const tail = withOwnFacts(cursor, options?.types);
        if (merging === undefined) return { ...tail, entries: identifying(tail.entries) };
        const h = merging;
        merging = undefined;
        const from = start === null ? Number.NEGATIVE_INFINITY : Date.parse(start);
        const told = h.events.filter((e) => e.t >= from);
        const logged = tail.entries.filter((e) => e.entry.t >= from);
        // The uses the live log holds: told live already (#35).
        for (const { entry } of logged)
          if (entry.type === USE_PICTURE_EVENT)
            liveUses.add(`${String(entry['chat'])}/${String(entry['answer'])}`);
        dropped.history = h.events.length - told.length;
        dropped.log = tail.entries.length - logged.length;
        // A history's event has no place in the log: the cursor stays the log's.
        return {
          ...tail,
          entries: [
            ...seasonFirst(cursor),
            ...identifying(
              mergeHistory({ ...h, events: told }, logged, options?.types) as LogTail['entries']
            ),
          ],
        };
      },
    },
  }) as PluginContext['events'];
  // Its own spec, its queries resolving a username through the account's people (game-bots 0.67.0).
  const inner = await statePlugin<Kept>(specOf(ctx.people, OWN_QUERIES)).create(
    Object.create(ctx, { bus: { value: bus }, events: { value: events } }) as PluginContext
  );
  const reads = inner.interface?.state as Record<string, (input?: unknown) => unknown>;
  /** The name an item has now, by one it had. */
  const now = (name: string): string =>
    currentItemName((reads['itemLinks']?.() ?? []) as ItemLink[], name);
  /** How many times the item names changed, when last looked at; none (`null`) before. */
  let namesSeen: number | null | undefined = null;
  const keyOfPair = (p: { old: string; new: string }): string => JSON.stringify([p.old, p.new]);
  /** The pairs of item names the owner was told of, or answered. */
  const namesTold = (): string[] => {
    const kept = ctx.store.read<unknown>(NAMES_TOLD);
    return Array.isArray(kept) ? (kept as string[]) : [];
  };
  /** Each pair of item names open that the owner was not told of, told in one notice, once. */
  const tellNames = (): void => {
    const f = reads['freshness']?.({ section: 'names' }) as { deltas?: number } | undefined;
    if (f?.deltas === namesSeen) return;
    namesSeen = f?.deltas;
    const open = (reads['itemNames']?.({ status: 'open' }) ?? []) as ItemPairView[];
    if (open.length === 0) return;
    const before = namesTold();
    const fresh = open.filter((p) => !before.includes(keyOfPair(p)));
    if (fresh.length === 0) return;
    ctx.store.write(NAMES_TOLD, [...before, ...fresh.map(keyOfPair)]);
    ctx.log.info(`${fresh.length} pair(s) of item names that look alike: the owner is asked`);
    ctx.notify(raisedText(fresh));
  };
  const latestLook = (): Look | null => (reads['latestLook']?.() ?? null) as Look | null;
  /** The look completed last, when last looked at. */
  let lookSeen: Look | null = null;
  /**
   * A complete look at the ingredient menu an event heard live completes: what it found that the
   * owner was not told of, in one notice. One that history completes is told of by none, and what
   * it found by the next live one that finds it still.
   */
  const tellLook = (e: BusEvent): void => {
    if (e.type !== INGREDIENTS_EVENT) return;
    const look = latestLook();
    if (look === null || (lookSeen !== null && sameLook(look, lookSeen))) return;
    lookSeen = look;
    const all = e['playback'] === true ? null : (reads['latestFound']?.() as LookFound | null);
    if (all == null) return;
    const kept = ctx.store.read<unknown>(LOOKS_TOLD);
    const before = Array.isArray(kept) ? (kept as string[]) : [];
    const done = new Set(before);
    const fresh: string[] = [];
    const isNew = (...of: string[]): boolean => {
      const key = JSON.stringify(of);
      if (done.has(key)) return false;
      fresh.push(key);
      return true;
    };
    const found: LookFound = {
      look,
      items: all.items.filter((m) => isNew('item', m.item, m.raised)),
      unknown: all.unknown.filter((u) => isNew('label', u.label)),
      pairs: all.pairs.filter((p) => isNew('pair', p.old, p.new)),
    };
    if (fresh.length === 0) return;
    ctx.store.write(LOOKS_TOLD, [...before, ...fresh].slice(-LOOKS_TOLD_MAX));
    ctx.log.info(`a complete look at the ingredient menu: ${fresh.length} finding(s) told`);
    ctx.notify(lookText(found));
  };
  /** The creations at risk (docs/game-bots.md §6.4): what the owner is told of them. */
  const risks = new RiskWatch(ctx.store.read<Partial<RisksKept>>(RISKS));
  let riskDue: TimerHandle | undefined;
  /** Sends `notices`, what was told kept first, and waits for the next answer due. */
  const tellRisks = (notices: readonly string[]): void => {
    ctx.store.write(RISKS, risks.kept());
    for (const text of notices) told(text);
    ctx.clock.clearTimeout(riskDue);
    const due = risks.due();
    riskDue =
      due === undefined
        ? undefined
        : ctx.clock.setTimeout(
            () => tellRisks(risks.tick(ctx.clock.now())),
            Math.max(0, due - ctx.clock.now())
          );
  };
  /**
   * A live event that tells of a creation at risk: an answer in a player's flow no template reads,
   * or an outcome, its creation kept with no author or not. History is neither.
   */
  const atRisk = (e: BusEvent): void => {
    if (e['playback'] === true) return;
    if (e.type === FLOW_REFUSED_EVENT && typeof e['shown'] === 'string') {
      const { chat, flow, shown } = e as unknown as NotRead;
      if (risks.notRead({ chat, flow, shown, t: e.t })) tellRisks([]);
      return;
    }
    if (e.type !== GENERATED_EVENT) return;
    const { chat, kind, answer, name } = e as unknown as Pick<
      Creation,
      'kind' | 'name' | 'text'
    > & { chat: string; answer: string | null };
    const id = `${chat}/${answer ?? ''}`;
    const kept = creationKept(id);
    const lost =
      e['owner'] !== true && kept?.author.player === null ? { id, kind, name } : undefined;
    const waited = risks.due() !== undefined;
    const notices = risks.outcome({ chat, kind, t: e.t }, lost, ctx.clock.now());
    if (waited || notices.length > 0) tellRisks(notices);
  };
  const places = (): LoreState['places'] =>
    (reads['get']?.({ path: 'places' }) ?? {}) as LoreState['places'];
  const bestiary = (): Bestiary => (reads['get']?.({ path: 'bestiary' }) ?? {}) as Bestiary;
  const players = (): LoreState['players'] =>
    (reads['get']?.({ path: 'players' }) ?? {}) as LoreState['players'];
  /** The pictures kept of the place, guardian or story `s` shows. */
  const mediaKept = (s: Sight): MediaEntry[] => {
    if (s.entity === 'story') {
      const all = creationsKept();
      return Object.hasOwn(all, s.key) ? (all[s.key]?.media ?? []) : [];
    }
    const all: Record<string, { media: MediaEntry[] }> =
      s.entity === 'place' ? places() : bestiary();
    return Object.hasOwn(all, s.key) ? (all[s.key]?.media ?? []) : [];
  };
  /**
   * The state stale, holding the season before a reset (#28): the owner told, the node stopped (the
   * shell's safety stop, kept until the owner clears it), so it never runs mixing two seasons.
   */
  const staleStop = (): void => {
    const season = reads['get']?.({ path: 'season' }) as LoreState['season'] | undefined;
    if (season?.stale !== true || season.since === null) return;
    const text = staleText(season.since);
    ctx.log.warn(text);
    ctx.notify(text);
    ctx.stop(
      `a reset of the game was seen at ${season.since}: the state holds the season before it`
    );
  };

  /** An entry for the entity `s` shows, handed to the state's reducer. */
  const give = (s: Sight, media: MediaEntry): void => {
    if (!live) return;
    const { entity, key, name } = s;
    // An item's (#33): who used it, or made it usable.
    const by = s.by === undefined ? {} : { player: s.by.player, owner: s.by.owner };
    // A use's shown through a link preview (#36): its URL with it.
    const url = s.url === undefined ? {} : { url: s.url };
    deliver?.(
      { type: MEDIA_EVENT, t: Date.parse(s.at), entity, key, name, media, ...by, ...url },
      undefined
    );
  };
  /** A notice of an item's picture not kept (#33): logged, and told the owner unless `quiet`. */
  const told = (text: string, quiet = false): void => {
    ctx.log.warn(text);
    if (!quiet) ctx.notify(text);
  };
  const sourceOf = (s: Sight): MediaEntry['source'] => ({
    chat: s.chat,
    message: s.message,
    via: s.via,
    at: s.at,
  });

  /**
   * Fetches the picture `s` shows, keeps its bytes, and gives its entry: whether to try again, the
   * fetch having thrown or answered why not (#32). A message without a photo is final.
   */
  const fetch = async (s: Sight, photo: Photos, none: boolean): Promise<boolean> => {
    const source = sourceOf(s);
    const unknown = (why: string): void => {
      ctx.log.warn(`the picture of ${s.entity} ${s.key} (message ${s.message}): ${why}`);
      if (none) give(s, { id: null, kind: 'unknown', source });
    };
    let r: Awaited<ReturnType<FetchPhoto>>;
    try {
      r = await photo.actions.photo({ chat: s.chat, message: s.message });
    } catch (e) {
      unknown(message(e));
      return true;
    }
    if (!r.ok) {
      unknown(r.error);
      return true;
    }
    if (r.media === null) {
      give(s, { id: null, kind: 'other', source });
      // A link preview found without a picture (#36), as a text: no one told.
      if (s.url !== undefined) return false;
      // An item's (#33): the owner told too.
      if (s.entity === 'item')
        told(unfetchableText(s.key, s.via === 'use' ? 'use' : 'utility', 'photo'));
      return false;
    }
    const { data, mime } = r.media;
    const id = mediaIdOf(data);
    const file = mediaFileOf(id) as string;
    try {
      if (!ctx.store.files.list().some((f) => f.name === file))
        ctx.store.files.write(file, data, { type: mime });
    } catch (e) {
      unknown(`not kept: ${message(e)}`);
      return false;
    }
    const size = imageSize(data);
    const width = r.media.width ?? size?.width;
    const height = r.media.height ?? size?.height;
    give(s, {
      id,
      kind: 'image',
      mime,
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
      source,
    });
    return false;
  };

  /**
   * Whether the picture `s` shows is still wanted: a place's, a guardian's or a story's while it has
   * none; a
   * player's while `s` is still their latest profile, its picture not fetched (#32).
   */
  const stillWanted = (s: Sight): boolean => {
    // An item's (#33): each use's own, until fetched (a newer version asks anew).
    if (s.entity === 'item') return true;
    if (s.entity !== 'player') return wantsPicture(mediaKept(s));
    const p = reads['profilePicture']?.({ player: s.key }) as ProfilePictureView | null | undefined;
    return p?.shown === true && p.seen === s.at && p.as_of !== s.at;
  };

  /**
   * The fetch of the picture `s` shows (its tag's), queued after the others: its `attempt`th, 0 the
   * first; one that fails is tried again later (`again`).
   */
  const ask = (tag: string, s: Sight, photo: Photos, none: boolean, attempt: number): void => {
    ctx.clock.clearTimeout(retries.get(tag));
    retries.delete(tag);
    fetching.add(tag);
    queue = queue
      .then(async () => {
        if (live && (await fetch(s, photo, none))) again(tag, s, attempt);
      })
      .finally(() => fetching.delete(tag));
  };
  /**
   * A failed fetch's retry (#32), after the delay its `attempt` names (`PICTURE_RETRIES`): a timer
   * outside the queue, which queues it like any other when due, if still wanted; after the last,
   * none, the picture waiting for its next sight.
   */
  const again = (tag: string, s: Sight, attempt: number): void => {
    if (!live) return;
    const delay = PICTURE_RETRIES[attempt];
    if (delay === undefined) {
      ctx.log.warn(
        `the picture of ${s.entity} ${s.key} (message ${s.message}): given up until its next sight, after ${PICTURE_RETRIES.length} retries`
      );
      return;
    }
    const timer = ctx.clock.setTimeout(() => {
      retries.delete(tag);
      const photo = ctx.useOptional<Photos>(PHOTO_INPUT);
      if (!live || photo === undefined || fetching.has(tag) || !stillWanted(s)) return;
      // A guardian's or a place's first failure recorded its `unknown` entry: none again.
      const none = (s.entity === 'place' || s.entity === 'guardian') && mediaKept(s).length === 0;
      ask(tag, s, photo, none, attempt + 1);
    }, delay);
    retries.set(tag, timer);
  };

  /** An event the state has applied: the entity it shows, if it still wants its picture. */
  const sight = (e: BusEvent): void => {
    const s = sightOf(e);
    if (s !== undefined) want(s);
    item(e);
    // An item made usable: what it holds, after its picture (`item`), whose bytes it may share.
    if ((e.type === GENERATED_EVENT && e['kind'] === 'utility') || e.type === CONTENT_EVENT)
      wantHeld(`${String(e['chat'])}/${String(e['answer'])}`);
  };
  /** Everything creation `id` holds that is still wanted: its content, one looked for, the others. */
  const wantHeld = (id: string): void => {
    wantContent(id);
    wantSought(id);
    wantOthers(id);
  };
  /** The creation `id`, as the state keeps it now. */
  const creationKept = (id: string): Creation | undefined => {
    const all = creationsKept();
    return Object.hasOwn(all, id) ? all[id] : undefined;
  };

  /** The bytes kept of the message `c` was in, as a picture of its item (src/item-pictures.ts). */
  const pictureHeld = (c: UtilityContent): MediaEntry | undefined =>
    itemMediaOf(
      (reads['get']?.({ path: 'item_pictures' }) ?? {}) as LoreState['item_pictures']
    ).find((m) => m.id !== null && m.source.chat === c.chat && m.source.message === c.message);

  /** Keeps the bytes of a content, whatever they are. */
  const keepBytes = (m: Media & { name?: string }): Saved => {
    const id = mediaIdOf(m.data);
    const file = mediaFileOf(id) as string;
    try {
      if (ctx.store.files.info(file) === undefined)
        ctx.store.files.write(file, m.data, { type: m.mime });
    } catch (e) {
      return { state: 'wanted', id: null, why: `not kept: ${message(e)}` };
    }
    const named = m.name === undefined ? {} : { name: m.name };
    return { state: 'kept', id, mime: m.mime, size: m.data.length, ...named };
  };

  /**
   * Fetches what `c` holds and keeps its bytes, whatever they are: a photo through `photo`, anything
   * else through `file`, each asked where the other found nothing, since each answers none for what
   * is the other's. A message that neither finds anything in holds nothing to keep.
   */
  const fetchContent = async (c: UtilityContent, account: Photos): Promise<Asked> => {
    const { photo, file } = account.actions;
    const request = { chat: c.chat, message: c.message };
    const wanted = (why: string): Saved => ({ state: 'wanted', id: null, why });
    const keep = (m: Media & { name?: string }): Asked => ({ saved: keepBytes(m) });
    const picture = pictureHeld(c);
    const kept =
      picture?.id == null ? undefined : ctx.store.files.info(mediaFileOf(picture.id) ?? '');
    if (picture !== undefined && kept !== undefined)
      return {
        saved: { state: 'kept', id: picture.id, mime: picture.mime ?? kept.type, size: kept.size },
      };
    const size = c.file?.size ?? 0;
    const { file: most, free } = ctx.store.files.limit();
    if (size > most || size > free)
      return {
        saved: wanted(
          size > most
            ? `its ${size} bytes are over the ${most} a file may be`
            : `its ${size} bytes are over the space left for this node's files`
        ),
      };
    const asPhoto = async (): Promise<Asked | undefined> => {
      const r = await photo(request);
      if (!r.ok) return { saved: wanted(r.error), again: 0 };
      return r.media === null ? undefined : keep(r.media);
    };
    const asFile = async (): Promise<Asked | undefined> => {
      if (file === undefined) return { saved: wanted('the account offers no `file`') };
      const r = await file(request);
      if (r.ok) return r.media === null ? undefined : keep(r.media);
      if (r.reason === 'gone') return { saved: { state: 'gone', id: null, why: r.error } };
      if (r.reason === 'retry') return { saved: wanted(r.error), again: r.retryAfterMs ?? 0 };
      return { saved: wanted(r.error) };
    };
    try {
      if (c.kind !== 'photo')
        return (await asFile()) ?? (await asPhoto()) ?? { saved: { state: 'none', id: null } };
      const got = await asPhoto();
      if (got?.saved.state === 'kept') return got;
      // Why a photo did not come, `file` tells: its message gone, or worth asking again.
      const why = await asFile();
      if (why?.saved.state === 'kept' || why?.saved.state === 'gone') return why;
      return got ?? why ?? { saved: { state: 'none', id: null } };
    } catch (e) {
      return { saved: wanted(message(e)), again: 0 };
    }
  };

  /**
   * What the item made usable of creation `id` holds, fetched if still wanted, queued after the
   * pictures: its `attempt`th, 0 the first. A fetch that failed is tried again as a picture's is
   * (`PICTURE_RETRIES`), its last delay again and again, since it has no next sight; what cannot be
   * kept now (over the node's file space, or refused by the network) waits for the next start. The
   * owner is told once of each content not kept, and why: never dropped without a word.
   */
  const wantContent = (id: string, attempt = 0): void => {
    const tag = `content:${id}`;
    const account = ctx.useOptional<Photos>(PHOTO_INPUT);
    const held = (): Creation | undefined => creationKept(id);
    if (account === undefined || fetching.has(tag) || held()?.saved?.state !== 'wanted') return;
    ctx.clock.clearTimeout(retries.get(tag));
    retries.delete(tag);
    fetching.add(tag);
    queue = queue
      .then(async () => {
        const c = held();
        if (!live || c?.content == null) return;
        const { saved, again: wait } = await fetchContent(c.content, account);
        if (!live) return;
        deliver?.({ type: SAVED_EVENT, t: ctx.clock.now(), creation: id, saved }, undefined);
        // Found to be of another kind than its confirmation names: the right one is looked for.
        wantSought(id);
        if (saved.state === 'kept') return;
        const what = `what ${c.name ?? id} holds (message ${c.content.message})`;
        const why = saved.why ?? 'its message holds no file and no photo';
        const later = wait !== undefined;
        // A fetch that failed, or a message that never told of a file: in the log alone, unless the
        // fetch goes on failing.
        const tell = later
          ? attempt === PICTURE_RETRIES.length
          : saved.state !== 'none' || c.content.file != null;
        const yet = saved.state === 'wanted' ? ' yet' : '';
        if (tell && (later || why !== c.saved?.why)) told(`Not kept${yet}: ${what}: ${why}`);
        else ctx.log.warn(`${what}: ${why}`);
        if (!later) return;
        const delay = Math.max(
          wait,
          PICTURE_RETRIES[Math.min(attempt, PICTURE_RETRIES.length - 1)] as number
        );
        retries.set(
          tag,
          ctx.clock.setTimeout(() => {
            retries.delete(tag);
            if (live) wantContent(id, attempt + 1);
          }, delay)
        );
      })
      .finally(() => fetching.delete(tag));
  };

  /**
   * Looks for what the item of `c` holds among the messages of its flow, each asked of the account
   * by its id: those of the kind its confirmation names, their bytes kept. `again` if a fetch
   * failed, after how long (ms); `why`, what could not be read.
   */
  const search = async (
    c: Creation,
    s: Seeking,
    account: Photos
  ): Promise<{
    found: { content: UtilityContent; saved: Saved }[];
    why?: string;
    again?: number;
  }> => {
    const { photo, file } = account.actions;
    const what = c.what ?? null;
    const found: { content: UtilityContent; saved: Saved }[] = [];
    const unread: string[] = [];
    const image = fitsWhat('photo', what);
    if (file === undefined && !image) return { found, why: 'the account offers no `file`' };
    for (let n = Number(s.after) + 1; n < Number(s.before); n += 1) {
      const at = String(n);
      if (s.not.includes(at)) continue;
      const request = { chat: s.chat, message: at };
      const r = file === undefined ? undefined : await file(request);
      if (!live) return { found, again: 0 };
      if (r?.ok === false) {
        if (r.reason === 'gone') continue;
        if (r.reason === 'retry') return { found, why: r.error, again: r.retryAfterMs ?? 0 };
        unread.push(`message ${at}: ${r.error}`);
        continue;
      }
      let media: (Media & { name?: string }) | null = r?.media ?? null;
      let kind: UtilityContent['kind'] = 'photo';
      let document: UtilityContent['file'] = null;
      if (media !== null) {
        const { name = '', mime, data } = media;
        document = { name, mime, size: data.length };
        kind = contentKindOf({ text: '', media: { kind: 'file' }, document });
      } else if (image) {
        const p = await photo(request);
        if (!live) return { found, again: 0 };
        if (!p.ok) return { found, why: p.error, again: 0 };
        media = p.media;
      }
      if (media === null || kind === 'other' || !fitsWhat(kind, what)) continue;
      const picture = kind === 'photo' || kind === 'file' ? kind : null;
      found.push({
        content: {
          ...request,
          media: picture,
          kind,
          text: null,
          file: document,
          url: null,
          via: 'search',
        },
        saved: keepBytes(media),
      });
    }
    return { found, ...(unread.length === 0 ? {} : { why: unread.join('; ') }) };
  };

  /**
   * The content of creation `id` looked for, if it still is, queued after the pictures: its
   * `attempt`th search, 0 the first. The last message of the right kind is the one, the bot having
   * asked again after an earlier; the others are kept beside it. Not sure but in a chat of the
   * owner's own, with no other: the account tells no one's name with a file. The owner is told of
   * one not found; a fetch that failed is tried again as a content's is.
   */
  const wantSought = (id: string, attempt = 0): void => {
    const tag = `sought:${id}`;
    const account = ctx.useOptional<Photos>(PHOTO_INPUT);
    const wanted = (): Creation | undefined => {
      const c = creationKept(id);
      return c?.sought?.state === 'wanted' ? c : undefined;
    };
    if (account === undefined || fetching.has(tag) || wanted() === undefined) return;
    ctx.clock.clearTimeout(retries.get(tag));
    retries.delete(tag);
    fetching.add(tag);
    queue = queue
      .then(async () => {
        const c = wanted();
        const s = c?.sought;
        if (!live || c === undefined || s === undefined) return;
        const r = await search(c, s, account).catch(
          (e: unknown): Awaited<ReturnType<typeof search>> => ({
            found: [],
            why: message(e),
            again: 0,
          })
        );
        if (!live) return;
        const now = { type: SAVED_EVENT, t: ctx.clock.now(), creation: id };
        const what = `what ${c.name ?? id} holds (${c.what ?? 'not named'})`;
        const where = `messages ${s.after} to ${s.before}`;
        if (r.again !== undefined) {
          ctx.log.warn(`${what}: looked for in ${where}: ${r.why ?? 'stopped'}`);
          deliver?.({ ...now, seeking: { state: 'wanted', why: r.why ?? 'stopped' } }, undefined);
          const delay = PICTURE_RETRIES[Math.min(attempt, PICTURE_RETRIES.length - 1)] as number;
          retries.set(
            tag,
            ctx.clock.setTimeout(
              () => {
                retries.delete(tag);
                if (live) wantSought(id, attempt + 1);
              },
              Math.max(r.again, delay)
            )
          );
          return;
        }
        const last = r.found.at(-1);
        if (last === undefined) {
          const why = r.why ?? `none of the ${where} holds it`;
          // One that could not be read may be it: asked for again at the next start.
          const state = r.why === undefined ? 'none' : 'wanted';
          deliver?.({ ...now, seeking: { state, why } }, undefined);
          told(`Not found${state === 'none' ? '' : ' yet'}: ${what}: ${why}`);
          return;
        }
        const others = r.found.slice(0, -1).map((x) => {
          const { via: _, ...content } = x.content;
          return { ...content, kept: x.saved.id };
        });
        const sure = others.length === 0 && isPrivate({ chat: s.chat });
        const content: UtilityContent = {
          ...last.content,
          ...(sure ? {} : { unsure: true as const }),
          ...(others.length === 0 ? {} : { others }),
        };
        deliver?.({ ...now, content, saved: last.saved, found: true }, undefined);
        ctx.log.info(
          `${what}: found in message ${content.message}, of ${where}${sure ? '' : ', whose sender the account does not tell'}${others.length === 0 ? '' : `; ${others.length} other(s) could be it`}`
        );
        // Its picture, as one heard is (`item`): readers show it as the item's, so only if sure.
        if (sure && content.media === 'photo' && last.saved.id !== null && c.name !== null)
          give(
            {
              entity: 'item',
              key: c.name,
              name: c.name,
              chat: content.chat,
              message: content.message,
              via: 'utility',
              at: c.at,
              by: { player: c.author.player, owner: false },
            },
            {
              id: last.saved.id,
              kind: 'image',
              mime: last.saved.mime ?? 'image/jpeg',
              source: { chat: content.chat, message: content.message, via: 'utility', at: c.at },
            }
          );
        wantContent(id);
      })
      .finally(() => fetching.delete(tag));
  };

  /**
   * The bytes of the other messages creation `id`'s content could be, each fetched once a start
   * until kept, or found to hold none.
   */
  const wantOthers = (id: string): void => {
    const tag = `others:${id}`;
    const account = ctx.useOptional<Photos>(PHOTO_INPUT);
    const wanted = (creationKept(id)?.content?.others ?? []).filter(
      (o) => o.kept === undefined && o.kind !== 'text'
    );
    if (account === undefined || fetching.has(tag) || wanted.length === 0) return;
    fetching.add(tag);
    queue = queue
      .then(async () => {
        for (const o of wanted) {
          if (!live) return;
          const { saved } = await fetchContent(o, account);
          if (!live) return;
          if (saved.state === 'wanted') {
            ctx.log.warn(`message ${o.message}, which ${id} could hold: ${saved.why ?? '?'}`);
            continue;
          }
          const other = { message: o.message, kept: saved.id };
          deliver?.({ type: SAVED_EVENT, t: ctx.clock.now(), creation: id, other }, undefined);
        }
      })
      .finally(() => fetching.delete(tag));
  };
  /**
   * An item made usable's picture an event shows (#33, src/item-pictures.ts): a use's answer, or
   * its creation's content, fetched at each, a photo (a failure kept as `unknown`, tried again as
   * any other); a GIF or a picture sent as a file kept as `other`, a use's told the owner (unless
   * played back), and so a use naming no one usable item. A use's answer edited is fetched again,
   * its latest version replacing the one before.
   */
  const item = (e: BusEvent): void => {
    const asked = itemAskOf(
      e,
      () => (reads['get']?.({ path: 'catalogue' }) ?? {}) as LoreState['catalogue'],
      now
    );
    if (asked === undefined) return;
    if (asked.notice !== undefined) told(asked.notice, e['playback'] === true);
    const s = asked.sight;
    if (s === undefined) return;
    // A use's entry is the reducer's (`withUse`: `unknown` until fetched, or `other`); a
    // creation's is given here.
    const recorded = s.via === 'use';
    // A GIF or a picture sent as a file: kept as such, not fetched.
    if (asked.other === true) {
      if (!recorded) give(s, { id: null, kind: 'other', source: sourceOf(s) });
      return;
    }
    const photo = ctx.useOptional<Photos>(PHOTO_INPUT);
    // No edge: where it was seen, without its bytes.
    if (photo === undefined) {
      if (!recorded) give(s, { id: null, kind: 'unknown', source: sourceOf(s) });
      return;
    }
    const tag = `item:${s.key}:${s.chat}/${s.message}`;
    // A link preview Telegram had not built yet (#36): asked for as a failed fetch is, later.
    if (asked.later === true) {
      if (!fetching.has(tag) && !retries.has(tag)) again(tag, s, 0);
      return;
    }
    // A failure kept as `unknown`, replaced once fetched (the same message's entry).
    ask(tag, s, photo, !recorded, 0);
  };
  /**
   * The picture `s` shows, fetched if its entity still wants one; a player's (#31) at each profile
   * of theirs that carries one, since they may change it at any time. A player's not fetched is
   * kept as nothing: their record tells the profile seen, and when its picture was last fetched.
   */
  const want = (s: Sight): void => {
    // A story the state keeps no creation of (before its season): nothing to picture.
    if (s.entity === 'story' && mediaKept(s).length === 0) return;
    if (s.entity === 'player') {
      const tag = `player:${s.key}:${s.chat}/${s.message}`;
      const photo = ctx.useOptional<Photos>(PHOTO_INPUT);
      // A profile the state keeps no player for (a bot's): nothing to fetch.
      if (fetching.has(tag) || photo === undefined || !stillWanted(s)) return;
      ask(tag, s, photo, false, 0);
      return;
    }
    const tag = `${s.entity}:${s.key}`;
    if (fetching.has(tag)) return;
    const media = mediaKept(s);
    if (!wantsPicture(media)) return;
    const none = media.length === 0;
    const photo = ctx.useOptional<Photos>(PHOTO_INPUT);
    if (photo === undefined) {
      // No edge: where it was seen first, without its bytes.
      if (none) give(s, { id: null, kind: 'unknown', source: sourceOf(s) });
      return;
    }
    // A new sight: fetched now, a retry due of an earlier one dropped (`ask`), its count anew.
    ask(tag, s, photo, none, 0);
  };

  /**
   * The backfill of the guardians (#31), once, after the migration to 0.68.0: the fights and the
   * guardians made the event log holds, handed to the reducer as history (announced to no one); the
   * start then asks for the pictures they lack (`askAgain`). A start's read of the whole log, which
   * MegaBotTron1999's D225 allows at a start alone.
   */
  const backfill = (): void => {
    if (ctx.store.read(BESTIARY_BACKFILL) === undefined) return;
    const entries = BESTIARY_TYPES.flatMap((type) => ctx.events.read({ type })) as BusEvent[];
    const sightings = sightingsInLog(entries);
    deliver?.({ type: BESTIARY_EVENT, t: ctx.clock.now(), sightings, playback: true }, undefined);
    queueMicrotask(() => ctx.store.remove(BESTIARY_BACKFILL));
    ctx.log.info(
      `${BESTIARY_BACKFILL} taken: ${entries.length} event(s) read, ${sightings.length} guardian sighting(s), ${Object.keys(bestiary()).length} guardian(s) kept`
    );
  };

  /**
   * What the log tells of the creations that the state lacks (src/backfill.ts), once, after the
   * migration to 0.85.0: handed to the reducer as history, which fills it in. The players' sightings
   * are read only for a guardian whose place is not known.
   */
  const backfillCreations = (): void => {
    if (ctx.store.read(CREATIONS_BACKFILL) === undefined) return;
    const unplaced = Object.values(creationsKept()).some(
      (c) => c.kind === 'guardian' && c.place == null
    );
    const types = [
      GENERATED_EVENT,
      ...(unplaced ? [PLAYER_TURN_EVENT, TRAVEL_EVENT, PROFILE_EVENT] : []),
    ];
    const entries = types.flatMap((type) => ctx.events.read({ type })) as BusEvent[];
    const facts = createdFactsIn(entries, sightingOf);
    deliver?.(
      { type: CREATED_FACTS_EVENT, t: ctx.clock.now(), ...facts, playback: true },
      undefined
    );
    queueMicrotask(() => ctx.store.remove(CREATIONS_BACKFILL));
    ctx.log.info(
      `${CREATIONS_BACKFILL} taken: ${entries.length} event(s) read, telling of ${facts.recipes.length} recipe(s), ${facts.equipment.length} piece(s) of equipment, ${facts.guardians.length} guardian(s)' places and ${facts.contents.length} content(s)`
    );
  };

  /**
   * What the log's unread answers tell of the creations kept without an author, and of the recipes
   * without what they take and give (`recoveredIn`), handed to the reducer as history. A start whose
   * state holds none not looked for before reads no log.
   */
  const recoverCreations = (): void => {
    const kept = ctx.store.read<{ templates?: unknown; ids?: unknown }>(AUTHORS_SOUGHT);
    const sought = new Set(
      kept?.templates === TEMPLATES && Array.isArray(kept.ids) ? (kept.ids as string[]) : []
    );
    const lacking = lackingIn(creationsKept()).filter(([id]) => !sought.has(id));
    if (lacking.length === 0) return;
    const entries = ctx.events.read({ type: FLOW_REFUSED_EVENT }) as BusEvent[];
    const facts = recoveredIn(entries, lacking);
    const event = { ...facts, equipment: [], guardians: [], contents: [], playback: true };
    deliver?.({ type: CREATED_FACTS_EVENT, t: ctx.clock.now(), ...event }, undefined);
    const left = lackingIn(creationsKept()).map(([id]) => id);
    ctx.store.write(AUTHORS_SOUGHT, { templates: TEMPLATES, ids: left });
    ctx.log.info(
      `${lacking.length} creation(s) without an author, or recipe(s) without what they give: ${entries.length} refusal(s) read, telling ${facts.authors.length} author(s) and ${facts.recipes.length} recipe(s)`
    );
  };

  /**
   * What the log tells of the item names never asked about (docs/game-bots.md §6.10), handed to the
   * reducer as history, which raises them: of every name, once, after the migration to 0.87.0; else
   * of the pairs the catalogue holds that were never raised. A start that finds none reads no log.
   */
  const backfillNames = (): void => {
    const every = ctx.store.read(NAMES_BACKFILL) !== undefined;
    if (!every && reads['holdsUnraised']?.() !== true) return;
    const entries = STATING_TYPES.flatMap((type) => ctx.events.read({ type })) as BusEvent[];
    const t = ctx.clock.now();
    const at = new Date(t).toISOString();
    const told = namesInLog(reads['get']?.() as LoreState, entries, at, every);
    deliver?.({ type: NAMES_LOG_EVENT, t, ...told, playback: true }, undefined);
    if (every) queueMicrotask(() => ctx.store.remove(NAMES_BACKFILL));
    ctx.log.info(
      `the item names never asked about: ${entries.length} event(s) read, telling when ${Object.keys(told.last).length} item(s) were last named, and ${told.pairs.length} pair(s) of names apart`
    );
  };

  /**
   * What the looks at the ingredient menu kept by game-bots 0.87.6 or earlier listed, which it did
   * not keep: read from the menu's pages in the log, once, and handed to the reducer as history.
   */
  const backfillMenus = (): void => {
    if (reads['holdsUnreadLook']?.() !== true || ctx.store.read(MENUS_READ) !== undefined) return;
    const entries = ctx.events.read({ type: INGREDIENTS_EVENT }) as BusEvent[];
    const menus = menusInLog(reads['get']?.() as LoreState, entries);
    const t = ctx.clock.now();
    deliver?.({ type: MENUS_LOG_EVENT, t, menus, playback: true }, undefined);
    ctx.store.write(MENUS_READ, { at: new Date(t).toISOString() });
    ctx.log.info(
      `what the looks at the ingredient menu listed: ${entries.length} page(s) read, telling of ${Object.keys(menus).length} rarities`
    );
  };

  /**
   * At each start (#32), the retries due being in memory alone: the picture of each guardian that
   * has none asked for once, from its confirmation, else its latest fight, as the state holds them
   * (no read of the log). A player's is not: their next profile fetches it.
   */
  const askAgain = (): void => {
    const photo = ctx.useOptional<Photos>(PHOTO_INPUT);
    if (photo === undefined) return;
    let asked = 0;
    for (const [name, g] of Object.entries(bestiary())) {
      const from = pictureSourceOf(g);
      if (from === null || !wantsPicture(g.media)) continue;
      asked += 1;
      want({ entity: 'guardian', key: name, name, ...from });
    }
    ctx.log.info(`the guardians' pictures still wanted: ${asked} asked for at the start`);
    // Each story whose picture is not fetched yet: a live one whose fetch failed, or was cut short.
    for (const [key, c] of Object.entries(creationsKept())) {
      const from = c.media?.findLast((m) => m.kind === 'unknown')?.source;
      if (c.kind === 'story' && from !== undefined)
        want({ entity: 'story', key, name: key, ...from });
    }
    // Each use whose picture is not fetched yet (#33): a live one whose fetch failed, or a past one
    // a rebuild from the exports gave (`withUse`), by its answer's message.
    const uses = usesWanted(
      (reads['get']?.({ path: 'item_pictures' }) ?? {}) as LoreState['item_pictures']
    );
    for (const { item: key, picture } of uses) {
      const { chat, message, at } = picture.media.source;
      const s: Sight = { entity: 'item', key, name: key, chat, message, via: 'use', at };
      const by = { player: picture.player, owner: false };
      // A use's shown through a link preview (#36): its URL kept with its picture.
      const url = picture.url === undefined ? {} : { url: picture.url };
      ask(`item:${key}:${chat}/${message}`, { ...s, by, ...url }, photo, false, 0);
    }
    ctx.log.info(`the items' uses' pictures still wanted: ${uses.length} asked for at the start`);
    // What each item made usable holds, not fetched yet: a live one whose fetch failed, one the
    // node's file space had no room for, or a past one the log or a seed told.
    const all = Object.entries(creationsKept());
    const contents = all.filter(([, c]) => c.saved?.state === 'wanted').length;
    const sought = all.filter(([, c]) => c.sought?.state === 'wanted').length;
    for (const [id, c] of all) if (c.kind === 'utility') wantHeld(id);
    ctx.log.info(
      `the contents still wanted: ${contents} asked for at the start, ${sought} looked for`
    );
  };

  /**
   * A rebuild from `h` done (its catch-up read it): what the state before it held that no message
   * tells, handed to the reducer as history (announced to no one), then the history removed.
   */
  /**
   * The past uses a rebuild gave (#33, #35), each told the owner once, as a live one is: one whose
   * picture `photo` cannot fetch (a GIF, a picture sent as a file), kept as such; one whose text
   * named several usable items, or none, kept not at all. A use the live log holds was told live,
   * and one an earlier rebuild told is not told again (`USES_TOLD`). Their photos are asked for at
   * the start (`askAgain`).
   */
  const pastUses = (h: History): void => {
    const pictures = (reads['get']?.({ path: 'item_pictures' }) ??
      {}) as LoreState['item_pictures'];
    // Those the rebuilt state keeps (of its season, named by one usable item).
    const kept = new Set(
      Object.values(pictures).flatMap((x) =>
        x.pictures.map((p) => `${p.media.source.chat}/${p.media.source.message}`)
      )
    );
    const catalogue = (reads['get']?.({ path: 'catalogue' }) ?? {}) as LoreState['catalogue'];
    const before = ctx.store.read<string[]>(USES_TOLD);
    const done = new Set(Array.isArray(before) ? before : []);
    const from = start === null ? Number.NEGATIVE_INFINITY : Date.parse(start);
    let n = 0;
    for (const e of h.events) {
      const u = e.type === USE_PICTURE_EVENT && e.t >= from ? e : undefined;
      if (u === undefined || typeof u['chat'] !== 'string' || typeof u['answer'] !== 'string')
        continue;
      const at = `${u['chat']}/${u['answer']}`;
      if (liveUses.has(at) || done.has(at)) continue;
      let text: string | undefined;
      if (kept.has(at)) text = itemAskOf(e, () => catalogue, now)?.notice;
      else {
        // Named no one item when it came: those the catalogue gives it now, unless only one.
        const typed = typeof u['typed'] === 'string' ? u['typed'] : '';
        const matches = usableMatches(typed, catalogue, now);
        text = unmatchedText(typed, matches.length === 1 ? [] : matches);
      }
      if (text === undefined) continue;
      done.add(at);
      n += 1;
      told(text);
    }
    if (n > 0) ctx.store.write(USES_TOLD, [...done]);
    ctx.log.info(`the past uses told the owner: ${n}`);
  };
  const rebuilt = (h: History, before: unknown): void => {
    const kept = keptAcross(before, {
      media: MEDIA_EVENT,
      amend: AMEND_EVENT,
      saved: SAVED_EVENT,
    });
    for (const e of kept.events) deliver?.({ ...e, playback: true }, undefined);
    pastUses(h);
    queueMicrotask(() => ctx.store.remove(HISTORY));
    ctx.log.info(
      `${HISTORY} taken: ${h.events.length} event(s) of ${Object.keys(h.chats).length} chat(s), read by game-bots ${h.version} on ${h.made}; the season from ${start ?? 'the first event'}, ${dropped.history} history event(s) and ${dropped.log} log event(s) before it dropped; the state rebuilt from it and the log, ${kept.pictures} picture(s) and ${kept.amended} amended author(s) kept, the state before as ${BEFORE_HISTORY}`
    );
  };

  /**
   * At each start: every person the state keeps as a player looked up in the people directory,
   * each bot among them learned (`learnBots`), so that one first seen since is swept out.
   */
  const sweepBots = (): void => {
    const state = reads['get']?.() as LoreState | undefined;
    const n = state === undefined ? 0 : learnBots(peopleKept(state));
    if (n > 0) ctx.log.info(`${n} bot(s) learned at the start: nothing kept of them as players`);
  };

  /** A seed of pictures in its store (tools/media-seed): taken, then removed. */
  /**
   * The players' sightings of a seed (#19), handed to the reducer as one event, then the seed
   * removed: they add to the steps kept, and touch nothing else (no picture, no file).
   */
  const sightings = (): void => {
    const kept = ctx.store.read<{ owner?: string | null; players?: unknown }>(SIGHTINGS_SEED);
    if (kept === undefined) return;
    const r = sightingsSeedSchema.safeParse(kept);
    if (!r.success) {
      ctx.log.warn(`${SIGHTINGS_SEED} not taken: ${r.error.message}`);
      return;
    }
    deliver?.(
      { type: SIGHTINGS_EVENT, t: ctx.clock.now(), owner: r.data.owner, players: r.data.players },
      undefined
    );
    queueMicrotask(() => ctx.store.remove(SIGHTINGS_SEED));
    const n = Object.values(r.data.players).reduce((a, p) => a + Object.keys(p.steps).length, 0);
    ctx.log.info(
      `${SIGHTINGS_SEED} taken: ${Object.keys(r.data.players).length} player(s), ${n} step(s) seen`
    );
  };
  /** The creations of a seed (#20), handed to the reducer as one event, then the seed removed. */
  const creationsSeed = (): void => {
    const kept = ctx.store.read(CREATIONS_SEED);
    if (kept === undefined) return;
    const r = creationsSeedSchema.safeParse(kept);
    if (!r.success) {
      ctx.log.warn(`${CREATIONS_SEED} not taken: ${r.error.message}`);
      return;
    }
    const before = Object.keys(creationsKept()).length;
    deliver?.(
      { type: CREATIONS_EVENT, t: ctx.clock.now(), creations: r.data.creations },
      undefined
    );
    const { corrections = [] } = r.data;
    const was = creationsKept();
    if (corrected(was, corrections) !== was) {
      // A dated fact of the node's own log, so that a rebuild makes them again.
      ctx.record(CORRECTED_RECORD, { corrections });
      deliver?.({ type: CORRECTED_EVENT, t: ctx.clock.now(), corrections }, undefined);
    }
    const now = creationsKept();
    for (const c of corrections) {
      const id = `${c.chat}/${c.message}`;
      const made = Object.hasOwn(now, id) && now[id]?.name === c.name;
      ctx.log[made ? 'info' : 'warn'](
        `${CREATIONS_SEED}: the correction of ${c.kind} ${c.name}: ${made ? `kept as ${id}` : `not made, no such creation kept as ${c.was}, or another has its outcome`}`
      );
    }
    queueMicrotask(() => ctx.store.remove(CREATIONS_SEED));
    const added = Object.keys(creationsKept()).length - before;
    ctx.log.info(`${CREATIONS_SEED} taken: ${r.data.creations.length} creation(s), ${added} new`);
  };
  const creationsKept = (): LoreState['creations'] =>
    (reads['get']?.({ path: 'creations' }) ?? {}) as LoreState['creations'];

  /** An author amended (#20), handed to the reducer: the creation's id, or why not. */
  const amendCreation = (input: unknown): z.infer<typeof amendOutput> => {
    const r = amendInput.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not an amendment' };
    if (!live) return { ok: false, error: 'not running' };
    const before = creationsKept();
    deliver?.({ type: AMEND_EVENT, t: ctx.clock.now(), ...r.data }, undefined);
    const after = creationsKept();
    if (after === before) return { ok: false, error: 'no such creation' };
    const id = Object.keys(after).find((k) => {
      const was = Object.hasOwn(before, k) ? before[k] : undefined;
      return was === undefined || was.history.length !== after[k]?.history.length;
    });
    return id === undefined ? { ok: false, error: 'no such creation' } : { ok: true, id };
  };

  /**
   * An item a creation message forwarded to another bot names: written to the node's own log as a
   * dated fact and handed to the reducer, unless it tells nothing new (nothing written): the
   * catalogue lists it already, and when it was made is known.
   */
  const catalogueForwarded = (input: unknown): z.infer<typeof forwardedOutput> => {
    const r = forwardedInput.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not an item' };
    if (!live) return { ok: false, error: 'not running' };
    const { item, at } = r.data;
    const tells = reads['forwardedTells']?.({ item, at });
    if (tells === 'known') return { ok: true, added: false };
    ctx.record(FORWARDED_RECORD, r.data);
    deliver?.({ type: FORWARDED_EVENT, t: ctx.clock.now(), ...r.data }, undefined);
    tellNames();
    return { ok: true, added: tells === 'item' };
  };

  /**
   * The owner's answer on two item names (docs/game-bots.md §6.10): written to the node's own log as
   * a dated fact and handed to the reducer, unless refused, or theirs already (nothing written).
   */
  const answerItemNames = (input: unknown): z.infer<typeof namesAnsweredOutput> => {
    const r = nameAnswerSchema.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not an answer' };
    if (!live) return { ok: false, error: 'not running' };
    const why = reads['namesRefused']?.(r.data) as string | null;
    if (why !== null) return { ok: false, error: why };
    const pair = (): ItemPairView | undefined =>
      ((reads['itemNames']?.({ name: r.data.old }) ?? []) as ItemPairView[]).find(
        (p) => p.old === r.data.old && p.new === r.data.new && p.joined === null
      );
    const was = pair();
    if (was?.status === r.data.answer && was.by === 'owner') return { ok: true, pair: was };
    // They know of the pair: one they leave open is not asked about again.
    const before = namesTold();
    const key = keyOfPair(r.data);
    if (!before.includes(key)) ctx.store.write(NAMES_TOLD, [...before, key]);
    ctx.record(NAMES_RECORD, r.data);
    deliver?.({ type: NAMES_EVENT, t: ctx.clock.now(), ...r.data }, undefined);
    const now = pair();
    return now === undefined ? { ok: false, error: 'not taken' } : { ok: true, pair: now };
  };

  /**
   * The owner's answer on an item the ingredient menu misses (docs/game-bots.md §6.11): written to
   * the node's own log as a dated fact, with the looks that missed it, and handed to the reducer,
   * unless refused, or theirs already (nothing written).
   */
  const answerMissingItem = (input: unknown): z.infer<typeof missingAnsweredOutput> => {
    const r = missingAnswerSchema.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not an answer' };
    if (!live) return { ok: false, error: 'not running' };
    const why = reads['missingRefused']?.(r.data) as string | null;
    if (why !== null) return { ok: false, error: why };
    const { item, answer } = r.data;
    const missing = (): MissingItem | undefined =>
      ((reads['missingItems']?.({ item }) ?? []) as MissingItem[])[0];
    const was = missing();
    if (was === undefined) return { ok: false, error: 'not missing' };
    if (was.status === answer) return { ok: true, item: was };
    const { rarity, first, last } = was;
    const fact = { item, answer, rarity, first, last };
    ctx.record(MISSING_RECORD, fact);
    deliver?.({ type: MISSING_EVENT, t: ctx.clock.now(), ...fact }, undefined);
    const now = missing();
    return now === undefined ? { ok: false, error: 'not taken' } : { ok: true, item: now };
  };

  /**
   * Several answers on items the ingredient menu misses, given at once: one dated fact of those taken
   * and one change of the state; one refused stops none of the others.
   */
  const answerMissingItems = (input: unknown): z.infer<typeof missingItemsAnsweredOutput> => {
    const r = missingAnswersSchema.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not answers' };
    if (!live) return { ok: false, error: 'not running' };
    const { facts, same, refused } = reads['missingAnswers']?.(r.data) as ReturnType<
      typeof missingAnswersOf
    >;
    if (facts.length > 0) {
      ctx.record(MISSING_RECORD, { answers: facts });
      deliver?.({ type: MISSING_EVENT, t: ctx.clock.now(), answers: facts }, undefined);
    }
    return { ok: true, answered: [...same, ...facts.map((f) => f.item)], refused };
  };

  /**
   * A guardian a creation message forwarded to another bot names, with that message's photo:
   * written to the node's own log as a dated fact and handed to the reducer, unless it changes
   * nothing (nothing written): one the bestiary knows, with a level, and a picture already or none
   * given. The picture's bytes are kept in the files first, its entry in the fact. One made before
   * the season's start is refused, as the bestiary keeps none.
   */
  const bestiaryForwarded = (input: unknown): z.infer<typeof guardianForwardedOutput> => {
    const r = guardianForwardedInput.safeParse(input);
    if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'not a guardian' };
    if (!live) return { ok: false, error: 'not running' };
    const { name, picture } = r.data;
    const at = new Date(Date.parse(r.data.at)).toISOString();
    const season = reads['get']?.({ path: 'season' }) as LoreState['season'] | undefined;
    const since = season?.since ?? null;
    if (since !== null && Date.parse(at) < Date.parse(since))
      return { ok: false, error: 'before the season' };
    const kept = bestiary();
    const was = Object.hasOwn(kept, name) ? kept[name] : undefined;
    const given =
      picture !== undefined && (was === undefined || pictureOf(was) === null) ? picture : undefined;
    if (was !== undefined && was.level !== null && given === undefined)
      return { ok: true, added: false, pictured: false };
    let media: MediaEntry | undefined;
    if (given !== undefined) {
      const { data, mime } = given;
      const id = mediaIdOf(data);
      const file = mediaFileOf(id) as string;
      try {
        if (ctx.store.files.info(file) === undefined)
          ctx.store.files.write(file, data, { type: mime });
      } catch (e) {
        ctx.log.warn(`the picture of guardian ${name}, forwarded: not kept: ${message(e)}`);
        return { ok: false, error: `its picture not kept: ${message(e)}` };
      }
      const size = imageSize(data);
      const width = given.width ?? size?.width;
      const height = given.height ?? size?.height;
      media = {
        id,
        kind: 'image',
        mime,
        ...(width === undefined ? {} : { width }),
        ...(height === undefined ? {} : { height }),
        source: { chat: '', message: '', via: 'forwarded', at },
      };
    }
    const fact = {
      name,
      level: r.data.level,
      at: r.data.at,
      ...(media === undefined ? {} : { media }),
    };
    ctx.record(GUARDIAN_FORWARDED_RECORD, fact);
    deliver?.({ type: GUARDIAN_FORWARDED_EVENT, t: ctx.clock.now(), ...fact }, undefined);
    return { ok: true, added: was === undefined, pictured: given !== undefined };
  };

  const seed = (): void => {
    const kept = ctx.store.read(MEDIA_SEED);
    if (kept === undefined) return;
    const r = seedSchema.safeParse(kept);
    if (!r.success) {
      ctx.log.warn(`${MEDIA_SEED} not taken: ${r.error.message}`);
      return;
    }
    const written = new Set(ctx.store.files.list().map((f) => f.name));
    let files = 0;
    for (const [id, base64] of Object.entries(r.data.files)) {
      const data = Uint8Array.from(Buffer.from(base64, 'base64'));
      const file = mediaFileOf(id);
      if (file === undefined || mediaIdOf(data) !== id) {
        ctx.log.warn(`${MEDIA_SEED}: ${id} is not its bytes' id, left out`);
        continue;
      }
      if (written.has(file)) continue;
      try {
        ctx.store.files.write(file, data, { type: sniffMime(data) ?? 'application/octet-stream' });
      } catch (e) {
        ctx.log.warn(`${MEDIA_SEED}: ${id} not kept: ${message(e)}`);
        continue;
      }
      written.add(file);
      files += 1;
    }
    let entries = 0;
    for (const [key, place] of Object.entries(r.data.places))
      for (const m of place.media) {
        // An image whose bytes it does not hold is left out.
        if (m.id !== null && !written.has(mediaFileOf(m.id) ?? '')) continue;
        entries += 1;
        give({ entity: 'place', key, name: place.name, ...m.source }, m);
      }
    // Each place's requirements, as of when told: the state keeps those told since, if any.
    const told = Object.entries(r.data.requirements ?? {});
    const before = places();
    for (const [code, q] of told)
      deliver?.(
        {
          type: REQUIREMENTS_EVENT,
          t: Date.parse(q.as_of),
          chat: '',
          place: { name: q.name, code },
          level: q.level,
          items: q.items,
          guardians: q.guardians,
          met: null,
        },
        undefined
      );
    const after = places();
    const taken = told.filter(
      ([code]) => (Object.hasOwn(before, code) ? before[code] : undefined) !== after[code]
    ).length;
    // Once the state that took it is kept: its save is a microtask the entries queued before.
    queueMicrotask(() => ctx.store.remove(MEDIA_SEED));
    ctx.log.info(
      `${MEDIA_SEED} taken: ${entries} picture(s) of places, ${files} file(s) new, ${taken} of ${told.length} place(s)' requirements`
    );
  };

  /**
   * A picture's or a content's bytes, by its id (the core's `Media`, D153): none if not kept; why
   * not, never thrown.
   */
  const media = (input: { id: string }): MediaResult => {
    const file = mediaFileOf(input.id);
    if (file === undefined) return { ok: false, error: `not a picture's id: ${input.id}` };
    try {
      const kept = ctx.store.files.read(file);
      if (kept === undefined) return { ok: true, media: null };
      const data = new Uint8Array(kept.buffer, kept.byteOffset, kept.byteLength);
      const entry = mediaEntryOf(
        {
          places: places(),
          bestiary: bestiary(),
          players: players(),
          item_pictures: reads['get']?.({ path: 'item_pictures' }) ?? {},
          creations: creationsKept(),
        } as LoreState,
        input.id
      );
      const all = Object.values(creationsKept());
      const content = all.find((c) => c.saved?.id === input.id)?.saved;
      const other = all
        .flatMap((c) => c.content?.others ?? [])
        .find((o) => o.kept === input.id)?.file;
      const size = imageSize(data);
      const width = entry?.width ?? size?.width;
      const height = entry?.height ?? size?.height;
      return {
        ok: true,
        media: {
          data,
          mime:
            entry?.mime ??
            content?.mime ??
            other?.mime ??
            sniffMime(data) ??
            'application/octet-stream',
          ...(width === undefined ? {} : { width }),
          ...(height === undefined ? {} : { height }),
        },
      };
    } catch (e) {
      return { ok: false, error: message(e) };
    }
  };

  const offered = Object.fromEntries(
    Object.entries(inner.interface?.state ?? {}).filter(([q]) => !Object.hasOwn(OWN_QUERIES, q))
  );
  return {
    ...inner,
    async start() {
      await inner.start?.();
      live = true;
      if (history !== undefined) rebuilt(history, was?.state);
      seed();
      sightings();
      creationsSeed();
      sweepBots();
      backfill();
      backfillCreations();
      recoverCreations();
      backfillNames();
      backfillMenus();
      tellNames();
      lookSeen = latestLook();
      askAgain();
      if (risks.due() !== undefined) tellRisks(risks.tick(ctx.clock.now()));
      // No history to take, and the state holds the season before a reset: stopped again.
      if (history === undefined) staleStop();
    },
    async stop() {
      live = false;
      for (const timer of retries.values()) ctx.clock.clearTimeout(timer);
      retries.clear();
      ctx.clock.clearTimeout(riskDue);
      await queue;
      await inner.stop?.();
    },
    interface: {
      ...inner.interface,
      state: { ...offered, media },
      actions: {
        ...inner.interface?.actions,
        amendCreation,
        catalogueForwarded,
        bestiaryForwarded,
        answerItemNames,
        answerMissingItem,
        answerMissingItems,
      },
    },
  };
}

export const loregameStatePlugin: Plugin = {
  manifest: {
    ...base.manifest,
    config,
    inputs: {
      ...base.manifest.inputs,
      [PHOTO_INPUT]: {
        type: 'interface',
        members: ['actions.photo'],
        contract: { 'actions.file': { output: fileResultSchema, optional: true } },
        optional: true,
        help: "The account's photos (telegram-user, D151): each picture of a place or a guardian fetched once, at its first sight, a story's at its creation, a player's profile picture at each profile of theirs heard, and an item's at each use and its creation (#33); a failed fetch tried again after 1 min, 10 min, 1 h, 6 h and 24 h, then at its next sight; each guardian without a picture asked for again at a start; and what each item made usable holds, any file of it through `file` (D255), its retries going on every 24 h; without it, where a place or guardian was seen, no bytes",
      },
    },
    interface: {
      ...base.manifest.interface,
      state: {
        ...base.manifest.interface?.state,
        media: {
          help: "A picture's bytes, by its id (sha256:<hex>, as the places', the guardians', the profile pictures', the stories' and the items' `media` give it), or those of what an item made usable holds (its creation's `saved`): its data, type and size; none if not kept",
          input: z.object({ id: z.string() }),
          output: mediaResultSchema,
        },
      },
      actions: {
        ...base.manifest.interface?.actions,
        amendCreation: {
          help: "Sets a creation's author (#20): by its id, or its kind and exact name or story text; a creation never seen is added with it. Each change is kept, and no seed or replay overrides it. For an owner's correction, or a proof a consumer checked",
          input: amendInput,
          output: amendOutput,
        },
        catalogueForwarded: {
          help: "Adds an item to the catalogue from a creation message forwarded to another bot: its exact name, its rarity as the message tells it, and the message's original time. Kept as a dated fact of the node's own log, so a rebuild keeps it; an item listed already is not added: when it was made alone is kept, if not known, for its name's history (itemNames), and otherwise nothing changes nor is logged. No discovery: its first owner discovers it; and not seen by the game (seen null) until a later sighting",
          input: forwardedInput,
          output: forwardedOutput,
        },
        bestiaryForwarded: {
          help: "Adds a guardian to the bestiary from a creation message forwarded to another bot: its exact name, its level (L<n>), the message's original time, and the message's photo, its picture, if given. One the bestiary lacks is added (first and as_of that time); one it knows keeps its level and times, and is given the picture if it has none. Kept as a dated fact of the node's own log, so a rebuild keeps it; one that changes nothing logs nothing. One made before the season's start is refused. Its author stays its creation's",
          input: guardianForwardedInput,
          output: guardianForwardedOutput,
        },
        answerItemNames: {
          help: "The owner's answer on two item names that look alike (itemNames): `same`, one item renamed by hand, which every query then answers under the new name, its history and its creator the old one's; `different`, two items; `open`, not told. For the owner alone to give, never to be worked out: the game has distinct items whose names differ only by a capital, a space or an @. Any answer may be changed, one the game's words gave included, and nothing kept is lost by it: undone, each name has exactly what it had. Refused, with why: a name the catalogue does not list, the older name given as the newer, a name linked to another already or in a circle, two names other answers tell different, and one whose older name was given to a new item since. Kept as a dated fact of the node's own log, so a rebuild keeps it; nothing is announced but the answer",
          input: nameAnswerSchema,
          output: namesAnsweredOutput,
        },
        answerMissingItem: {
          help: "The owner's answer on an item a complete look at the ingredient menu misses (missingItems): `removed`, no longer in the game: its catalogue entry says so, and everything kept of it stays; `exists`, still in it: not asked about until a later look misses it again; `open`, not told. For the owner alone to give: an absence proves nothing by itself. Any answer may be changed, and the bot naming the item again undoes it. An item renamed is answered with answerItemNames instead, and is missing no more. Refused, with why: a name the catalogue does not list, one linked to another, and an item no look misses. Kept as a dated fact of the node's own log, so a rebuild keeps it",
          input: missingAnswerSchema,
          output: missingAnsweredOutput,
        },
        answerMissingItems: {
          help: "Several answers of the owner's at once, each as answerMissingItem takes one: kept as one dated fact and applied as one change of the state, which its readers hear of once. One refused stops none of the others (`refused`, each with why); of an item answered twice, the last answer stands",
          input: missingAnswersSchema,
          output: missingItemsAnsweredOutput,
        },
      },
    },
  },
  create,
};

/** The module's plugin entry (MegaBotTron1999's docs/bot-os-api.md §7.2). */
export const plugins: Plugin[] = [loregameStatePlugin];
