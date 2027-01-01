# @regnotron/game-bots

The turns of the group's game bots, read on the turn plugins of `@megabottron1999/turns`:

- `src/replies.ts`: what a turn of @LoreGameBot or @EpicLorelecBot brought (an item, nothing and
  why, a count: `Outcome`), their rests, their turn commands (`TURN_COMMANDS`), and the grammars of
  @LoreGameBot and @EpicLorelecBot. A @LoreGameBot turn is read whole (its place, its fight, its
  gain with the count and the stats, its level-up: [docs/game-bots.md](../../docs/game-bots.md) §5),
  and `loregame.turn` publishes it so;
- `src/loregame-state.ts`: the owner's state at @LoreGameBot (its schema, reducer and freshness);
- `src/order.ts`: which of two messages came first, by their ids; `src/utility-content.ts`: what an
  item made usable holds, told from the messages of its flow;
- `src/refusals.ts`: why the bot refuses a step of a flow, with its amounts; `src/claims.ts`: whose
  an outcome is when its confirmation was not read; `src/at-risk.ts`: what the owner is told of a
  creation at risk; `src/backfill.ts`: what the event log tells of the creations that the state
  lacks;
- `src/media.ts`: the pictures the state keeps: an entry's schema, its id (`sha256:<hex>`) and file,
  and which event shows which place;
- `src/bans.ts`: @LoreGameBot's bans, as the parser watches them (`BanWatch`);
- `src/accumulo.ts`: @LoreGameBot's accumulo: the bot's answers to `/accumulo` (`parseAccumulo`),
  whose they are (`AccumuloWatch`) and its mechanics (`ACCUMULO_MECHANICS`);
- `src/training.ts`: @LoreGameBot's training: the bot's answers to `/allenati` (`parseTraining`),
  whose they are (`TrainingWatch`) and its cooldown of a day (`TRAINING_MECHANICS`);
- `src/profile.ts`: @LoreGameBot's profile, the answer to `/info` and `/me` (`parseProfile`), and
  its levels' XP (`xpForLevel`, `levelForXp`); `src/profile-picture.ts`: a player's profile picture
  as the profiles show it;
- `src/skills.ts`: the `/abilita` menu (`parseSkillMenu`); `src/equipment.ts`: the answers to
  `/equipaggia` (`parseEquip`); `src/stats.ts`: a player's stats now, and their mismatches;
- `src/walk.ts`: the game's rules of moving, a pure walk up a player's ladder and down it and back,
  crafting what they lack from the recipes it is given; `src/reach.ts` walks it with the state's;
- `src/answer-watch.ts`: whose answer a message of the bot's own is, in the group, where it replies
  to no command (`AnswerWatch`, which the accumulo's, the training's, the gifts' and the market's
  watches are), an answer heard before its command held a moment and paired late (`takeLate`);
- `src/plugins/`: the parser plugins of @LoreGameBot and @EpicLorelecBot (`loregame`,
  `epiclorelec`), `loregame-state`, the state plugin on @LoreGameBot's turns (with the owner's
  readiness), and `epiclorelec-ready`, @EpicLorelecBot's readiness state.

@InventoryBot's parser, the plugin `inventorybot`, is the module `inventorybot` of
[InventoryBotTron](https://github.com/djjeck/InventoryBotTron), beside its grammar, with the same
plugin id and the same `inventorybot.turn` events. This module imports no other.

It plays nothing. The bots are described in [docs/game-bots.md](../../docs/game-bots.md).

**People by reference.** Every event and every state names a person by a player reference
(`src/player-ref.ts`): `{ id }`, their stable Telegram id, whenever it is known, else `{ username }`
alone, while no connector has seen them; **never both, never neither** (`playerRefSchema` and
`PlayerRef` refuse it). A username is looked up when shown, in the shell's people directory
(`ctx.people.person(id)`), never stored beside an id. The fields are `player` (none only for the
owner while the account knows neither), a gift's `to`, a company's `leader` and its members'
`player`. The state swaps a username it keeps alone for the id once the people directory gives it
(`loregame.identified`, its own, never published), or a rename (`loregame.renamed`, which pairs the
two as what it tells) moves it. A consumer reads `player.id`, else `player.username`;
`state.holders` answers each holder's `player` alone; `actions.amendCreation` takes `player`. The
state and the log read references alone: an event naming a person otherwise is refused, and the
node's own migration translates a state kept otherwise (docs/game-bots.md §6.3).

**A bot is no player.** A person the game's text names whom the people directory knows to be a bot
(`@QuestBot`, a gift's receiver) gets no player record, ban or purchase in the state, and is
credited with nothing; what its messages showed stays for the catalogue, the places and the
bestiary. The state node learns each one live and at each start, writes it to its own log as a dated
fact (`loregame-state.bot`) and keeps it in the section `bots`; one the directory sees later is
swept out then (docs/game-bots.md §6.3).

**The parser's own stores by id.** The bans and the flows the parser keeps across restarts, and the
inventory listings it remembers, key each person by their id whenever it is known (the sender's, the
account's own, the people directory's), else by their username alone, swapped for the id once known;
a store kept by username is re-keyed at the parser's start and as people are heard. No event changes
(docs/game-bots.md §6.3).

## Configuration

Every plugin is built from its node's config alone.

**The parsers** (`loregame`, `epiclorelec`, on the shell's `turnParserPlugin`): their `chat` input
is an edge from the owner's `telegram-user` node that reads the private chat with the bot
(`@LoreGameBot`, …), and the game's group too when the owner's turns there should count. They have
no config: each spec names its bot's turn (`turnCommands`, from `TURN_COMMANDS`), a fact of the game
rather than of a deployment (MegaBotTron1999's bot-os.md D70): one turn, its name first and its
aliases after it (D140), in the owner's order of preference, the bot's own command first, the shared
`/avventura` after it, abbreviations last: @LoreGameBot's `/lore`, `/avventura`, `/l`;
@EpicLorelecBot's `/rompimiilcazzo`, `/avventura`. The parser counts any of them, bare or addressed
to its bot, as the turn, and names it by its name (`/lore`, `/rompimiilcazzo`) in its events. **A
parser only reads** (MegaBotTron1999's bot-os.md D141): it publishes the owner's sends, the bot's
answers and what they announce, and keeps nothing of when a command may go again; that is a state's,
which a shell `player` binds to: @LoreGameBot's `loregame-state` (below), @EpicLorelecBot's
`epiclorelec-ready`, the shell's generic readiness state on `epiclorelec`'s events (its rest alone),
offered by this module. Each state is bound to its parser twice: its `events` input to the parser's
events output, its `parser` input to the parser's interface (the sends a player tells it of, which
it hands on). A shell `player` in the group sends the form that plays the most ready turns at once
(the bare `/avventura` when several bots are ready), and on a tie the first in that order. A node
saved with a `commands` config, as they had before, still runs: the key is ignored, and may be
removed from the graph. Each publishes `<id>.turn`, which the editor lists with its description, and
which, through `turnParserPlugin`, answers its turn commands (the shell's bot-os.md D98: a "too
soon" refused, any other outcome `ok`). The answers hold nothing back in the shell's outbox (its
D142): when a command may go again is the state's alone.

**Bans.** @LoreGameBot answers a banned player's every message with the ban, so `loregame` watches
all it hears (docs/game-bots.md §5.1). The owner's turn answered with a ban is the outcome `banned`,
a refusal; `loregame-state` holds the bot's commands until the ban ends. It also publishes
`loregame.ban` and `loregame.unban` for any player, the group's too, which `loregame-state` keeps;
the owner's ban it folds into the owner's readiness, every command held until it ends, so a shell
`player` sends nothing into a ban. To name the group's players, the edge from the `telegram-user`
node that reads the group must deliver every sender: no `senders` filter (the default,
`@LoreGameBot` and `me`, shows the bot's replies and the owner's messages alone, and the parser can
then place the owner's bans only).

**The accumulo.** A turn that finds it full carries the line `🔋 /accumulo pronto!`, which
`loregame` reads into the outcome of `loregame.turn` (`accumulo: { ready, sure }`; `sure` is false
when a story quotes the line, which the bot never writes twice), and the bot's answer to the owner's
`/accumulo` is published as `loregame.accumulo` (docs/game-bots.md §5.2). In the group the answer is
a message of its own, not a reply, so the parser pairs it with the oldest command waiting: it needs
the same edge as the bans, delivering every sender.

**Playing it: the shell's `player`.** The parser names `/accumulo`, with `/acc` its alias (the bot
takes both; one command, one state, D140), among its bot's commands (its spec's `commands`), and
`loregame-state` declares its mechanics (`ACCUMULO_MECHANICS`, MegaBotTron1999's bot-os.md D132,
D137, D141), so the `player` bound to the `loregame-state` node lists it, one row with both forms,
beside the turn, ticked by default, with its mechanics:

- **unlocked by the bot's word:** a turn with the bot's own line (one copy) makes it ready; never
  our count, and never a line a story quotes; a whole turn without the line withdraws it (a use
  whose answer was missed, a start that knew nothing);
- **legal only while `/lore` rests:** the bot refuses it otherwise ("La lore è già pronta!", nothing
  spent), so the state reports it not ready while the turn is free, and ready again at the next
  turn; there is no condition in the player, which plays it as soon as it is legal;
- **its use ends the rest of the next `/lore`:** the state lets the `/lore` go at once (the game's
  rule, kept by the state: no effect is declared, which would make the player derive a condition);
- **its answers** are `loregame.answer` (`command: "/accumulo"`, with its `answer`) and
  `loregame.accumulo`, the owner's, wherever they come: a use is the success; "not yet" and the
  level gate withdraw its unlock, for no time, until the next turn's line; "already ready" is a
  refusal, nothing spent; a ban, like every command, until it ends;
- **a player that plays in the group** (MegaBotTron1999's D139): the bot answers its `/accumulo`
  with a message of its own, not a reply. The parser's watch pairs it with the oldest command
  waiting in the group, any player's (the player tells it each send, through the state), and the
  parser's pairing (below) gives the shell's parser the same send: both events are published, each
  declared the command's answer, the readiness records the answer, and the turns are free in the
  state at once. The player sees the answer at its next look, within seconds;
- **a use by hand** counts too, in private or in the group, `/acc` included: it is not ready again
  until the next turn's line.

**The training**, `/allenati` (docs/game-bots.md §5.3), is played the same way: the parser names it
in its vocabulary, `loregame-state` declares its mechanics (`TRAINING_MECHANICS`: a cooldown of a
day, 1440 minutes, after each success), and the player lists it, a row of its own, ticked by
default:

- **its answers** are a training, the success, which starts the day's wait, and "too soon", which
  holds it for the wait the bot states, to the second; a ban, like every command, until it ends;
- **the success replies to no command**, in private or in the group. The parser's watch pairs it as
  the accumulo's (`TrainingWatch`), with the same edge delivering every sender, and publishes every
  player's answers as `loregame.training` (`owner` true for the owner's); the owner's is
  `loregame.answer` too (`command: "/allenati"`), the shell's parser pairing it with the same send
  (below). Each is declared the command's answer, and the state starts the wait from it wherever it
  came, by hand too.

Nothing else is to configure: the player's checklist offers both, and its chat-out edge follows.

**Pairing the answers (MegaBotTron1999's D248).** The shell's parser pairs a message of the bot's
that replies to one of the owner's sends with it; one that replies to none, each parser's spec says
(`pair`). `loregame` pairs it with the send its own watches paired it with: an answer to `/accumulo`
or to `/allenati`, given the oldest command waiting in its chat, every player's it heard counted (so
another player's answer, the same words, is none of the owner's), within the watch's wait
(`src/answer-watch.ts`); the watches hear each message, and each send a player tells, before the
shell's parser, so that it pairs as they did, an answer heard before its send was told included. Any
other message: in private, the chat's last send, unanswered and at most two minutes older
(`firstInPrivate`); in the group, none. `epiclorelec` pairs by `firstInPrivate`: its "too soon"
replies to the command, and in private the first message after a turn answers it. Neither warns at
load that it declares no pairing.

**What it logs.** While an owner's `/accumulo` or `/allenati` waits for its answer, the parser logs
(the instance's output) the send it waits for and each message of the bot's in that chat: its id,
whether it replies to one, and what it made of it, never its text. An answer the parser does not
pair then shows whether it reached it at all. A send told twice (a player's, by each player of the
account; the account's own echo) waits for one answer.

**Profiles.** Any profile of the bot's (`/info`, `/me`, `/info <username>`), in any chat, is
published as `loregame.profile` for the player its first line names (docs/game-bots.md §5.5): every
line read, one it cannot read kept in `unread`; with its message's id (`message`) and what the
message carries besides its text (`media`: `photo`, the player's profile picture).

**The inventory.** `/zaino` and `/i` are published as `loregame.inventory`, a page at a time: the
first from the message, each turned from its edit (MegaBotTron1999's D144), with which page it is
from its ◀️ ▶️ buttons (D145; a short one has none, and is whole). The state takes a listing
followed to its last page as the whole inventory, and keeps every player's (docs/game-bots.md §5.8,
§6).

**The market.** Every update of the "📈 Mercato Fazionario 📉" and every market listed is published
as `loregame.market` (each company's value, change and direction); paired with the player's command,
the investments a listing shows them (`loregame.investments`), an investment (`loregame.invest`) and
a withdrawal (`loregame.cashout`); and any company's page (`/azienda`) as `loregame.company`. The
state keeps each company by an id of its own, its renames followed (its name the latest, emoji
included), with its latest value, its page and its series through time; those the market no longer
quotes apart, as gone (back if quoted again, forgotten two weeks after their newest value); the
bot's updates' schedule (learned from their times: those missed are marked, one off it is out of
turn); and every player's investments (docs/game-bots.md §5.11, §6). The history before it ran can
be seeded once from the exports (`tools/market-seed`).

**The shop.** Every listing of the shop (`/negozio`, `/shop`), in any chat, is published as
`loregame.shop` for the player it names: the day's items (each its rarity, tags and price, and `✅`,
bought by that player) and the day's sagra; a listing its buttons edit back into one is read again,
and a purchase its buttons confirm (the confirmation, then the listing edited back with the item
`✅`) is published as `loregame.purchase`: the item reaches the buyer's inventory, its price leaves
their coins. The shop is the same for every player and changes at midnight Italian time, so the
state keeps one list, the day's, with each player's purchases apart, and every item ever seen on
sale; `loregame-state.shopChanged` announces a new day's items, or the day's told otherwise, with
those never seen on sale before (docs/game-bots.md §5.12, §6).

**`/negozio`** (`/shop`) is among the bot's commands the parser names, and the state declares it
ready again at midnight in Italy (`resetsAt`, MegaBotTron1999's D165): any player's listing, in any
chat, holds it until then, since the shop has nothing new to say before. A shell `player` bound to
the state lists it, ticked by default (it is not interactive): one with no command list in its
config plays it, once a day, soon after midnight. **It needs MegaBotTron1999 0.1.67 or later**,
whose manifests know `resetsAt`.

**The generators.** A generator's confirmation, replying to its player's command, and its outcome, a
message of its own, are paired by the name it repeats (a story's, or an item made usable, by the
oldest waiting in its chat, a story's of its place first, a player's latest only), and published as
`loregame.generated`: every `/genera…` command's outcome the season's exports hold, with its author
(docs/game-bots.md §5.13). The generator leaves its player's inventory, what it made or gave enters
it, its reward and cost move their coins, a guardian made is recorded at their place, and a season
made takes its faction's season generators. A recipe's creation costs its generator and coins, and
gives its player nothing: its product is what the recipe makes. An outcome whose player is not known
is published too, of none. The confirmations and previews waiting for their outcome (`waiting`), and
the messages an answer of the bot's may still be to (`flow-said`), are kept in the parser's store,
so that a creation a restart falls into is published all the same, with its player. The moving box
opened (`/usa`) is `loregame.used`: the box out, what it held in (docs/game-bots.md §5.13, §6).

**Generator flows.** While a player is in a `/genera…` flow, the bot takes their messages, from any
chat, as its input, a command too. `generatorStepOf(message)` (`src/generators.ts`, pure, exported
for consumers) reads any message of the bot's as a step of a flow:
`{ flow, flows, step, ends, outcome }` (`flow` the command's kind, none for a format several flows
share, `flows` those it may be of; `step` one of `prompt`, `picker`, `retry`, `progress`,
`confirmation`, `refusal`, `cancel`, `outcome`), every template of the exports, each picker's states
and the older wordings, NFC. `loregame` follows every player's flow (`src/flows.ts`), the player's
across the chats it reads: it opens at a prompt or a picker answering their `/genera…`, closes at
its confirmation, an outcome, an ending refusal, a cancel or an answer to any command of theirs that
is no step, and reopens at a retry answering a message of theirs (a stuck picker). An answer to a
command that is no `/genera…` (a `/usa` refused with `Troppi oggetti trovati …`) is that command's,
never a step that opens or moves a flow, unless their flow waits for input and took the command as
its input. A message replying to nothing goes to the flow it can continue (docs/game-bots.md §5.13);
one that several could is ambiguous, none chosen. Messages come out of order, so the parser goes by
their ids, and holds an outcome up to 2 seconds for what is not heard yet (docs/game-bots.md §5.13).
It publishes `loregame.flow` (`chat`, `player`, `owner`, `open`, `flow`, `step`, `message`) only
when one opens or closes, and keeps the flows across a restart (its store's `flows`), as the bans.
Each refusal in a flow is `loregame.flowRefused`, with the bot's words whole, why and its amounts
(`src/refusals.ts`), after the confirmation too; one several players' could be of names each
(`among`), and an answer in a flow in words never seen is one too (`step` `unread`): its player's
creation stays theirs where the name they typed, the button pressed or the lack of any other tells
it (docs/game-bots.md §5.13), and is of no one where two could be its author. The owner is told,
through the graph's `owner-notice`, of each creation kept with no author and of each new wording not
read in a player's flow, 3 of those a day at most (docs/game-bots.md §6.4). The group's edge must
deliver every sender, as for the bans. A command the owner sends while their flow waits for input
(open at a prompt, a picker or a retry) is the flow's input, not a turn: no `loregame.sent` is
published for it, and no watch waits for its answer; a player's send then is treated the same, with
a warning. The recipe picker's filter menus (`Filtra ingredienti …`,
`<category>\n\nScegli un filtro:`) are its picker's states.

**The recipes.** A player's list of recipes (`/ricetta`), a recipe's answer (`/ricetta <name>`: what
they lack, and what they hold of what it takes) and a recipe made are published as
`loregame.recipes`, `loregame.recipe` and `loregame.recipeMade`, each for the player it names. The
state keeps the game's recipes (each one's level, what it takes and gives), known from their
creation until an answer or a craft tells them anew, and each player's (how many items they lack,
and which). Each recipe's description is one field of its answers (`description`): its creation's
text, else the story its first craft recited, the two copies kept underneath, and `described` tells
which recorded it and whether they agree. An answer sets the inventory of the items it names,
exactly; a recipe made takes its items out, puts what it gives in, adds one to the player's
`recipes`, and marks it made for them (`starred`, as their list's `[*]` does; a later list is the
authority). What a recipe gives (`made`, as a craft showed it; `gives`, as its creation told it) is
the game's secret: use it to choose, never show it to players or to what writes to them
(docs/game-bots.md §5.14, §6).

**The catalogue.** Every item any of these events names with its rarity (a drop, a level-up, an
inventory, a gift, a place's requirements, the shop), anyone's, is kept once in the state's
catalogue, with when and how it was first seen, and when the game itself first saw it (`seen`). The
ingredient picker of `/generaricetta` names items too, those nobody has owned yet included: the
parser publishes them as `loregame.ingredients` (`src/ingredients.ts`), and each enters the
catalogue as `via: recipe`, discovered by no one, so that its first owner still discovers it. A name
cut on its button is left out until the item is selected, when the text names it whole; a button may
tell no rarity, and the entry's is then empty until a later sighting tells it (docs/game-bots.md
§5.14). `actions.catalogueForwarded` adds one from a creation message forwarded to another bot (an
item made in a private chat with the bot, which the state never sees): its exact name, its rarity
and the message's original time, as `via: forwarded`, a dated fact of the node's own log that a
rebuild keeps; of an item listed already, only when it was made is kept, if not known, for its
name's history (docs/game-bots.md §6.10); and the item is discovered by its first owner, not by
this. Such an entry is `seen: null` until the game's first sighting of it after, whose time it
takes; any other entry is seen at its `first`. `loregame-state.itemsCatalogued` announces the new
ones (docs/game-bots.md §6).

**Gifts.** `/give`, `/dai` and `/paga` (coins) are published as `loregame.gift`, with the id of the
message read (`answer`), paired with the giver's command (the answer replies to none; a refusal
replies to it, and ends its wait), and so are the owner's notices in private of a gift received:
each of the owner's once, its answer in the group and its notice in private being one gift. The
state moves the items or the coins from the giver to the receiver, each player's (docs/game-bots.md
§5.10).

**The places.** `/vai` and `/v` are published as `loregame.travel` (an arrival with what it
consumed, where one is, a refusal), each the player's whose command it replies to, and any place's
requirements as `loregame.requirements`, wherever the bot states them: a refusal, and the answer to
`/requisiti <name>` (alias `/req`, among the spec's `commands`), whoever asked. The state keeps the
places (`state.places()`), each place's requirements as last told (`requirements_as_of`: a
statement, or an arrival, which tells what the place takes now; one older than those held is not
taken), sets a player's `location`, and takes what an arrival consumed from their inventory.
Entering a place takes its items whichever way one comes; a guardian a place asks is one made there
by anyone, and the state keeps which have been (`state.guardians()`), as refusals, `/requisiti` and
arrivals tell; a neutralizing ticket (`loregame.neutral`) opens the neutral ladder for 10 hours a
ticket (a player of `Il Neutrale` needs none, and a ticket's player is asked no guardian there).
`state.trip({ to })` plans a trip before it is made: the way, and what each step takes of the
player; `state.reach({ player? })` tells how far a player can move now: from where they are (back
from the neutral ladder first), up their faction's ladder, each step's level, guardians and items
taken from a copy of their inventory, re-entered steps paid again, an item not held crafted from the
state's recipes; K (`reached`), the step they stop at (`next`, each item it takes classified, and
what they would lack), `top`, or why it cannot be told (`unknown`); and `down`, the deepest step of
their own ladder they can walk down to and back up from. It is the walk of `src/walk.ts` (pure,
exported for consumers: `walkUp`, `walkDown`, `recipesForWalk`, `ladderOfAlignment`), which owns the
game's rules of moving and takes the places, guardians, recipes and player as plain data, so a
consumer that knows more recipes than the state walks with its own (docs/game-bots.md §5.9, §6).

**The pictures.** An arrival, a `/v` and a season's creation card (its generator's outcome) are a
photo of the place; `loregame.travel` and `loregame.generated` carry the answer's message id
(`answer`). The state keeps each place's pictures (`media`, newest last), fetching each once, at the
place's first sight heard live, through the account's `photo` (below); a turn's photo is its story's
or its enemy's, not its place's, and stories and enemies are not kept yet (docs/game-bots.md §6.2).

**Skills and equipment.** The `/abilita` menu and the answers to `/equipaggia` that change or list
the equipment are published as `loregame.skills` and `loregame.equipment`, each the player's whose
command it replies to (docs/game-bots.md §5.6, §5.7). A point spent with the menu's buttons makes
the bot edit the menu: the parser asks for edits (MegaBotTron1999's D144), reads those of a menu
replying to `/abilita` alone, and publishes each as the player's menu now (`edited: true`); the
state takes the level raised and the point gone for a purchase. On a shell before D144, or for an
edit missed, the next menu or profile tells it the same way.

**Level-ups.** Any message of the bot's that ends in a level-up, whatever brought it, is published
as `loregame.levelUp` for the player it is about (docs/game-bots.md §5.4): the owner's in private,
else the sender of the message it replies to, else the player whose training it paired.

**A reset of the game.** The bot's `Reset completato!`, which answers the admin's confirmed reset,
is published as `loregame.reset` (`chat`, `message`), live or replayed; the question before it
(`Stai per resettare TUTTO...`) is none (docs/game-bots.md §5.9).

## The state: `loregame-state`

The owner's state at @LoreGameBot, kept by MegaBotTron1999's `statePlugin` from what the `loregame`
parser reads (`src/plugins/loregame-state.ts`, its reducer in `src/loregame-state.ts`). In the graph
editor, add a `loregame-state` node and bind its two inputs, both required: `events` to the
`loregame` node's events output, and `parser` to its interface (the sends a shell player tells the
state of, handed on to the parser, MegaBotTron1999's D141). A shell `player` of @LoreGameBot binds
its `state` input to this node's interface. In the graph file:

```json
{
  "nodes": [{ "id": "loregame-state", "plugin": "loregame-state" }],
  "edges": [
    { "from": "loregame.events", "to": "loregame-state.events", "type": "events" },
    { "from": "loregame.interface", "to": "loregame-state.parser", "type": "interface" },
    { "from": "telegram-user.interface", "to": "loregame-state.photo", "type": "interface" },
    { "from": "loregame-state.interface", "to": "lore-player.state", "type": "interface" }
  ]
}
```

**Its pictures** need a third input, `photo`, optional: bind it to the owner's `telegram-user`
node's interface (members `actions.photo`, MegaBotTron1999's D151, and `actions.file`, D255; the
edge is the leave to download from the chats it reads). It fetches each place's picture once, at its
first sight heard live (its creation card, else an arrival or a `/v`), and each guardian's (its
confirmation, else a turn that fought it), and keeps the bytes in its node's files (D149),
`sha256-<hex>`, the same picture once; `state.places()` gives each place's `media` (each entry's
`id`, `kind`, type, size and where it was seen) and `state.media({ id })` the bytes, as the core's
`MediaResult` (D153). Unbound, it keeps where each place was first seen, no bytes. **The module
needs MegaBotTron1999 0.1.133 or later** (D255's `file`). The pictures the exports hold, and each
place's requirements as last told in them, can be seeded (`tools/media-seed`): the file put in its
store is taken at its next start, the requirements of a place only where those it holds are older,
or none.

**`/requisiti`** (`/req`) is among the bot's commands the parser names (its spec's `commands`), and
the state declares it `interactive` (it asks a place's name, the person's to choose): a shell
`player` bound to the state lists it, unticked by default, and never plays it unless the owner ticks
it.

**The bot's health** (docs/game-bots.md §5.16): whether @LoreGameBot is answering now. The parser
watches every message it reads and every send it is told of (`src/health.ts`): 4 minutes of the
bot's silence while one of its commands waits is `suspect`; a command sent since unanswered for 2
minutes, or 8 minutes of silence, `down`; the bot speaking again but replying to what was sent
before its silence, `catching-up` (its replay); a reply within 4 minutes of what it answers, `up`
(the bot lags for minutes on some days while live). It publishes each change as `loregame.health`
(`state`, `reason`, `latency`, at the change's time) and keeps it across a restart. The state keeps
it in the section `health`, with the latest 20 outages (each when it was suspected, found down,
began its replay and ended), and answers `state.health()`, for any node that should hold while the
bot is not answering. Nothing here probes the bot: a node that does, woken by `loregame.health`,
sends from the owner's account and tells the state of its send (`actions.sent`), and its answer is
read as any other.

It also keeps the **owner's readiness** at @LoreGameBot (the section `readiness`): when each of the
bot's commands may be played, reduced by the shell from the parser's events, with the owner's ban,
their `/accumulo` answers, their trainings, any player's shop listing, the bot `down` (every command
held until its health moves on) and the owner's generator flow folded in (`foldReadiness`), which a
shell player reads before each command (`state.ready`, `state.commands`, `state.bot`).

**Generator flows**: each player's `/genera…` flow while open, `players.<key>.flow`
(`{ flow, since, chat }`, none while closed), the owner's as the state's own, `owner.flow`, from
`loregame.flow`. **While the owner's is open every @LoreGameBot command is held**, as during a ban,
with no end (`why`: `the owner is in a /genera… flow`): a `player` bound to the state sends nothing,
which the bot would take as the flow's input, until the flow closes. A stuck picker holds it until a
command of the owner's is answered as a command. A replayed flow is applied as state, never acted
on. The migration to 0.66.0 adds them, none open.

**The season** (`season.since`) starts at the latest reset of the game: each player's **high-water
mark** (`players.<key>.high_water`, the highest ladder step seen at since then, docs/game-bots.md
§6.1) counts only what was seen since: a sighting before it is not kept (a reset's places are new).
A reset seen (`loregame.reset`, live or replayed) sets the start, unless the state holds a later
one, and `season.stale`, and clears nothing. Seen live, the node tells the owner (`ctx.notify`) that
the state still holds the season before it and to backfill from exports that include the reset
(tools/lore-history), then clear the stop; and it stops (`ctx.stop`). At a start with no history to
take and the state stale, it does so again. A replayed reset never stops or tells. A history taken
clears `stale`. Only a reset sets the start: live, replayed, or a history's `since`.

Its config is `pin`, the paths of the state its panel draws first (the first two make the line on
its card; by default `inventory.held` and `owner.as_of`). It has no `season_start`: a saved config
holding one loads, the key ignored, and the key can be deleted. `state.mark({ name?, at? })` gives a
player's mark as of any time this season (`{ step, code, since }`), and a seed of the exports'
sightings (tools/sightings-seed, `sightings-seed.json` in its store) reaches it back before the live
log.

It keeps **who created what** this season (the section `creations`, docs/game-bots.md §6.4): each
thing a generator made (§5.13), by a unique id, its outcome's message (`<chat>/<message>`), with its
kind, its exact name (a story: its text, as its confirmation recited it), its code, when, and its
author (by reference: their id, else their username until it is known). A creation made before the
season's start is not kept, and a new start drops those before it. Its author can be amended
(`actions.amendCreation`): a creation made in a private chat is never seen, so its author is learned
later, from an owner's correction or a proof a consumer checked; each change is kept in its
`history`, and no seed or replay overrides it. `loregame-state.created` announces each new one, from
live news, and `loregame-state.creationAmended` each amendment. A seed of the exports'
(tools/creations-seed, `creations-seed.json` in its store) reaches it back before the live log.

It reads **`/generaricetta`**: a recipe created is a creation of kind `recipe` (its name, level,
description, and `gives`, the item it makes), by the author its preview names, accepted at its
outcome, the preview's edits read. A guardian's creation keeps the place it was made at (`place`),
an item made usable's what it holds (`content`: its message, its words, its file's name, type and
size; `saved`: the bytes of any file, a script, an audio, a GIF or a picture, fetched over the same
edge and kept in the node's files; and `sought`, where one not heard, or not of the kind its
confirmation names, is looked for by its id, docs/game-bots.md §6.9; `loregame.content` tells it
anew when a message is heard late), an item's the tags and level its outcome gave, and a story's its
picture (`media`, fetched through `photo` as a place's is). A creation whose player is not known has
an author of none. **The migrations to 0.85.0 and 0.86.0** have the next start read the event log
once for the recipes' ingredients, the equipment's levels, the guardians' places and the contents'
messages the state lacks, and the latter asks for the picture of every story kept without one; **the
migration to 0.86.1** has it look for each content that is not of the kind its confirmation names
(docs/game-bots.md §6.4). A creation kept with another's outcome or content is put right by a seed's
`corrections` (tools/creations-seed/README.md). Each discovery keeps its `place` too, and a craft's
recipe is named by what it took or gave, else by its story.

It asks **whether two item names are one item's** (docs/game-bots.md §6.10): an admin of the game
may rename an item by hand (`la torta di @alice` becomes `la torta di alice`), and distinct items
exist whose names differ no more than that, so nothing in the names tells. Two catalogued names of
the same rarity that look alike are a question, told to the owner once (`ctx.notify`); the bot's own
words may tell them apart, never make them one. The owner answers with
`actions.answerItemNames({ old, new, answer })` (`same`, `different` or `open`), and may change any
answer: nothing kept is joined, only read together, so that every query answers a renamed item under
its current name and takes any name it had (`state.get` alone gives the records as kept). A
consumer:

- shows the pairs to the owner from `state.itemNames({ status: 'open' })`, each with whether the
  ingredient menu lists its names (`menu`) and what the data says of it (`says`), and hears
  `loregame-state.itemNamesRaised`, `itemNamesSettled` and `itemNamesAnswered`;
- holds, if it reports discoveries, a `loregame-state.discovery` that says `maybe` (the older names
  it may be) until its pairs are told;
- resolves the names it holds of its own with `state.itemName({ name, at? })`, or many at once with
  `currentItemName(links, name, at?)` (`@regnotron/game-bots/item-names.ts`) over
  `state.itemLinks()`, `at` the original time of a creation's message: an old name may be given to a
  new item.

It asks **what became of the items the ingredient menu misses** (docs/game-bots.md §6.11): a menu of
`/generaricetta` turned through whole, with nothing selected, shows the items the game has, so one
it should list and does not was removed, or renamed, or is there all the same. The owner, told once
of what each such look finds, answers. To have a look, open the menu in any chat the account reads
and turn every page, under one filter, or none. A consumer:

- shows the questions to the owner from `state.missingItems()` (each with its `candidates`, what it
  may be called now), and the names to be read whole, by selecting them in the menu, from
  `state.menuLooks()`'s `unknown`;
- answers with `actions.answerMissingItem({ item, answer })` (`removed`, `exists` or `open`), or, of
  an item renamed, `actions.answerItemNames({ old: item, new, answer: 'same' })`; of several at
  once, `actions.answerMissingItems({ answers })`, one change whatever their number;
- asks once of an item that is the older name of an open pair: an answer on it settles the pair;
- hears `loregame-state.menuLookFound`, `missingItemAnswered`, `missingItemsAnswered` and
  `missingItemFound`;
- offers no item whose entry in `state.catalogue()` says `removed`;
- finds the schemas in `@regnotron/game-bots/looks.ts` (`missingItemSchema`, `missingAnswerSchema`,
  `missingAnswersSchema`, `menuLooksSchema`, `lookFoundSchema`).

It keeps **who discovered what** this season (the section `discoveries`, docs/game-bots.md §6.6):
**an item is discovered by its first owner**, whatever its rarity: its first drop for anyone, first
sighting in an inventory listing, first craft, first purchase (the buyer, `via` `purchase`) or first
gift (the giver, `gift`), a shop's listing never; and each recipe's first craft, with the item it
gave and its story (the bot's `e …` line), each with who found it and when. Each item's discovery
also keeps **its first ownership in a group chat** (`group`, by the same rules, with the same
fields): the discovery itself when it happened in a group; `null` for one in a private chat until
the item's first ownership in a group, which no later one moves, and which is no new discovery. A
group chat is a Telegram chat with a negative id, or an IRC channel (`isGroupChat`,
`src/discoveries.ts`). `state.discoveries({ kind?, since?, player? })` and
`state.discovery({ kind, name })` read them; `loregame-state.discovery` announces each, from live
news. The migration to 0.61.0 starts it empty; a rebuild from the exports fills it. The migration to
0.63.0 finds each item an inventory holds by its holder, when the state last set it, unless found
earlier. The migration to 0.76.0 gives each item's discovery its `group`: itself if it happened in a
group, else the earliest group ownership the state keeps with its chat (a recipe's first craft, a
page of a player's latest inventory listing), else `null`; a history taken again gives the exact
one. `src/rarity.ts` classifies rarities (`isSpecialRarity`: neither a ladder's step, `B<n>`,
`M<n>`, `N<n>`, nor a craft's, `L<n>`), for other repositories; the discoveries do not use it.

It keeps **the guardians** (the section `bestiary`, docs/game-bots.md §6.7): each guardian seen made
(a generator's outcome, `loregame.generated`, which carries its confirmation's message id,
`confirmation`) or fought (any player's turn whose fight names it, by its exact name, emoji and
all), its level as last told, and its pictures: a turn that fights an enemy shows the enemy's
picture, not its story's, and a guardian's confirmation is a photo of the picture its player gave.
Each is fetched once, through `photo`, from its confirmation, else the first fight heard live while
it has none, as a place's is. `state.bestiary({ name?, author? })` reads them, the earliest first,
each with its author (its creation's, §6.4: an id, else a username; none if not known), its
creation's id and its latest picture (`picture`, for `state.media({ id })`).
`actions.bestiaryForwarded` adds one from a creation message forwarded to another bot (a guardian
made in a private chat with the bot, which the state never sees): its exact name, its level
(`L<n>`), the message's original time, and the message's photo (the core's `Media`, an image), kept
as its picture (`via: forwarded`); a guardian it knows keeps its level and times, and is given the
picture only if it has none. A dated fact of the node's own log that a rebuild keeps; one that
changes nothing logs nothing, and one made before the season's start is refused. **The migration to
0.68.0** adds it empty and leaves a mark (`bestiary-backfill` in its store): the next start reads
the event log once for the fights and the guardians made in it (a guardian whose outcome carries no
confirmation is given its player's flow closed at it, `loregame.flow`), then fetches the picture of
each that has none, from its confirmation, else its latest fight, if the message is still there.

**A failed fetch** of any picture (a place's, a guardian's or a player's: one that threw or answered
why not; a message without a photo is final) **is tried again** after 1 minute, 10 minutes, 1 hour,
6 hours and 24 hours, then waits for its next sight, with a warning at each failure and one at the
last (`given up until its next sight`). Each wait is a timer outside the one-at-a-time queue,
dropped once the picture is wanted no more (pictured since, or the player's newer profile seen). The
retries are in memory alone, so **each start asks once** for the picture of every guardian still
without one, from its confirmation, else its latest fight (no read of the log), and logs
`the guardians' pictures still wanted: <n> asked for at the start`; a player's waits for their next
profile.

It keeps **each player's profile picture** (`players.<key>.picture`, docs/game-bots.md §6.1;
`src/profile-picture.ts`), as last seen in any profile of theirs the account reads (a profile is a
photo of it): fetched through `photo` at each profile heard live that carries media, since a player
may change it at any time, or **none, as of** a profile without one.
`state.profilePicture({ player? })` reads it, the owner's unless named (a username or an id):
`picture` (as last seen, for `state.media({ id })`; none if their latest profile showed none), when
last seen so (`as_of`), the latest profile seen (`seen`, after `as_of` while its picture is not
fetched) and whether it carried one (`shown`), and every picture kept (`media`). It sends nothing: a
module that wants it fresh sends `/info <username>` itself, through its own chat-out edge, and the
state sees the answer like any other. The migration to 0.69.0 adds it, none, to every player.

It keeps **the pictures of the items made usable** (`item_pictures`, docs/game-bots.md §6.8;
`src/item-pictures.ts`): the photo @LoreGameBot answers a player's `/usa <text>` with
(`loregame.usePicture`), its latest version, for the one item the catalogue knows usable that the
text names (exactly, else by every word of it, as the game matches), and the image a player gave at
its creation (`loregame.generated`'s `content`, for `l'immagine`). Each is fetched through `photo`
and kept as the places' are (failures `unknown`, tried again; another kind of media `other`), with
who used it or made it usable. A use whose text names several items or none, and one answered with a
GIF or a picture sent as a file (which `photo` does not fetch), are told the owner (`ctx.notify`). A
`/usa` answered with a text whose link preview shows a picture is a use too: its picture fetched
through `photo` (Telegram's copy, MegaBotTron1999's D250), one not built yet asked for later as a
failed fetch is, one without a picture none, told no one; each such entry keeps the preview's `url`.
The bot gives such an answer as a message of its own, not a reply: it is paired with the one `/usa`
waiting in its chat, sent at most 5 seconds before it, and is none's if several wait. Live only: the
exports keep no link preview. `state.itemPictures({ item? })` reads them: each item's latest use's
picture (`use`), its creation's (`creation`), and every entry (`pictures`). The migration to 0.70.0
adds the section, empty. The reducer keeps a use as soon as it reads it (`unknown` until fetched),
so a rebuild from the exports (tools/lore-history; the usual HTML ones too) gives the past uses,
each one it could not keep told the owner once, and **each start asks once** for every use whose
picture is not fetched, by its answer's message, with the bounded retries
(`the items' uses' pictures still wanted: <n> asked for at the start`). The creations' pictures are
not backfilled.

It can be **rebuilt from the exports** (docs/game-bots.md §6.5): a history in its store
(`history.json`, tools/lore-history: every event the parser reads in the exports, with each chat's
span) is taken at the next start. The state before is kept as `state-before-history`, the state
starts empty, and its catch-up reads the history with its whole log, per fact: one the log saw
edited is the log's (an inventory's pages turned), one both read once the history's (the parser of
the day) with the live account's people, the history adding what the log lacks (a gap, a message not
read live, what came before the log); every amendment of an author and the places', the guardians',
the profile pictures' and the items' entries of the state before are given back to it, and nothing
is announced. The season starts at the later of the history's `since` (the latest reset in the
exports) and the start the state held, and every event before it, of the history and of the log, is
dropped, the count logged. Run it again on fresh exports whenever there is more to backfill, or a
parser that reads more.

It survives restarts, resumes from its cursor in the event log, so each turn is applied once (those
the parser published while it was down included), and announces each change as
`loregame-state.changed`.

It keeps the **bans** of every player the parser heard of, with when each ends (below), the owner's
**accumulo** (below), and the **inventory**: what the owner's turns gained (a drop with its `2x`
count, and the items the owner's level-ups give, whatever brought them), what each listing
(`/zaino`) says, and what the commands that change items took or gave (a gift, a purchase, a
generator, `/usa`, a recipe), per item its count, rarity, tags, when and by what (`via`). It is an
**estimate**: a listing sets each item it lists exactly, a whole one every item; a count no listing
has set is a floor (docs/game-bots.md §6). A turn cut off at Telegram's limit may have gained what
the reply lost: it changes no count, and marks the inventory `uncertain` in `state.freshness`.

**Its queries are cheap to ask again** (MegaBotTron1999's D227, its plugin guide's rules 2.5 to
2.7): the shell runs a query on the live state and copies its answer, and each query that works its
answer out (`reach`, `recipes`, `recipe`, `player`, `stat`, `profile`, `profilePicture`,
`inventory`, `players`, `holders`, `creations`, `creation`, `bestiary`, `itemPictures`,
`discoveries`, `discovery`, `mark`, `ban`, `market`, `marketHistory`, `investments`, `held`,
`count`) keeps it by the state's identity and its input (`src/kept.ts`), until the state changes:
its reducer returns a new state for a change and never changes the one it is handed, and no query
changes it. A query that names a player by username (`player`, `mark`, `ban`, `stat`, `profile`,
`profilePicture`, `inventory`, `investments`, `shop`, `recipe`, `trip`, `reach`, `creations`,
`bestiary`, `discoveries`) is asked by the id the account's people directory gives it, at query
time, unless the state still keeps that player by the username. Those that hand a section back as it
is (`places`, `catalogue`, `shopSeen`, …) cost nothing to answer; `shop` and `trip`, which depend on
the time asked, are worked out at each call.

| Interface                                                                        | Answers                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state.get({ path? })`                                                           | The state, or the value at a dotted path (`inventory.items`)                                                                                                                                                                                                                                                                                                                                                                          |
| `state.freshness`                                                                | How fresh each section is: its last snapshot, the deltas since                                                                                                                                                                                                                                                                                                                                                                        |
| `state.count({ name })`                                                          | How many of an item the owner holds, as the state estimates it                                                                                                                                                                                                                                                                                                                                                                        |
| `state.held()`                                                                   | Every item held, with its count                                                                                                                                                                                                                                                                                                                                                                                                       |
| `state.inventory({ player? })`                                                   | A player's inventory (the owner's unless named), and when it was listed whole                                                                                                                                                                                                                                                                                                                                                         |
| `state.places()`                                                                 | The game's places: what entering each takes, where one can go from it, their pictures (`media`)                                                                                                                                                                                                                                                                                                                                       |
| `state.media({ id })`                                                            | A picture's (a place's, a guardian's, a profile's, a story's, an item's) bytes, or those of what an item made usable holds, by its id (`sha256:<hex>`): `{ ok, media: { data, mime, width?, height? } \| null }` or `{ ok: false, error }`                                                                                                                                                                                            |
| `state.guardians()`                                                              | The places a guardian has been made at (by anyone), or not, as last told                                                                                                                                                                                                                                                                                                                                                              |
| `state.market()`                                                                 | The market now: the companies there are, by id, each its name and latest value; the updates' interval, the next due, those missed                                                                                                                                                                                                                                                                                                     |
| `state.marketHistory({ company?, since?, until?, gone? })`                       | Each company's values through time, by id: those there are (those gone too with `gone`; one by its id or any name it had), oldest first                                                                                                                                                                                                                                                                                               |
| `state.investments({ player? })`                                                 | A player's open investments (the owner's unless named), by company id, each worth now                                                                                                                                                                                                                                                                                                                                                 |
| `state.shop({ player?, at? })`                                                   | The shop's items for its day, each bought or not by the player (the owner unless named), and whether its day is today's                                                                                                                                                                                                                                                                                                               |
| `state.shopSeen()`                                                               | Every item seen on sale: its rarity, tags, first and latest day, and on how many days                                                                                                                                                                                                                                                                                                                                                 |
| `state.catalogue()`                                                              | Every item seen in the game: its rarity and tags, when and how it was first seen, and when the game itself first saw it (`seen`, `null` for a forwarded one not seen since), and when the owner said it is no longer in the game (`removed`, absent otherwise)                                                                                                                                                                        |
| `state.creations({ player?, kind?, name?, text?, since? })`                      | Who created what this season, the earliest first: by a player (username or id), a kind, an exact name or story text, made since a time                                                                                                                                                                                                                                                                                                |
| `state.creation({ id?, kind?, name?, text? })`                                   | One creation: by its id, or the season's earliest of a kind by its exact name or a story's text; none if not known                                                                                                                                                                                                                                                                                                                    |
| `state.bestiary({ name?, author? })`                                             | The guardians this season, the earliest first: each one's name, level, author (its creation's), creation id and latest picture (`picture`); one by its exact name, or an author's (username or id)                                                                                                                                                                                                                                    |
| `state.itemPictures({ item? })`                                                  | The items made usable whose picture the game showed, in name order: `{ item, use, creation, pictures }`, `use` its latest use's picture and `creation` its creation's (each `{ player, at, picture, url }`, or none), `pictures` every entry; one by its exact name                                                                                                                                                                   |
| `actions.amendCreation({ id? \| kind + name? \| text?, player, reason, made? })` | Sets a creation's author (a creation never seen is added): `{ ok: true, id }` or `{ ok: false, error }`                                                                                                                                                                                                                                                                                                                               |
| `actions.catalogueForwarded({ item, rarity, at })`                               | Adds an item to the catalogue from a creation message forwarded to another bot (`via: forwarded`, `first` the message's time, `seen: null`), a fact of the node's log; no discovery: `{ ok: true, added }` (`added: false`, listed already, nothing logged) or `{ ok: false, error }`                                                                                                                                                 |
| `actions.bestiaryForwarded({ name, level, at, picture? })`                       | Adds a guardian to the bestiary from a creation message forwarded to another bot (`level` `L<n>`; `picture` the message's photo, the core's `Media`, an image), or gives one known without a picture this one, a fact of the node's log; its author stays its creation's: `{ ok: true, added, pictured }` (both false: nothing changed, nothing logged) or `{ ok: false, error }` (`before the season` for one made before its start) |
| `state.trip({ to, player?, at? })`                                               | A trip planned: its way, each step's level, items and guardians (made or not), and whether it is open                                                                                                                                                                                                                                                                                                                                 |
| `state.reach({ player? })`                                                       | How far a player can move now: K (`reached`), the step they stop at (`next`, each item classified, what they would lack), `top`, or why not known (`unknown`); the recipes it crafted (`crafted`); how deep down their ladder they can go and come back (`down`)                                                                                                                                                                      |
| `state.players()`                                                                | Every player the state knows of, the owner first, each by reference (their id, else their username)                                                                                                                                                                                                                                                                                                                                   |
| `state.holders({ item })`                                                        | Who holds an item, by its exact name, with how many                                                                                                                                                                                                                                                                                                                                                                                   |
| `state.ban({ player? })`                                                         | A player's ban (the owner's unless named): `{ until, since }`                                                                                                                                                                                                                                                                                                                                                                         |
| `state.bans()`                                                                   | Every banned player, with their ban                                                                                                                                                                                                                                                                                                                                                                                                   |
| `state.accumulo()`                                                               | The owner's accumulo: the count, the bot's word, the drift                                                                                                                                                                                                                                                                                                                                                                            |
| `state.player({ name })`                                                         | A player by username or id: level, turns, rest, accumulo, training, XP                                                                                                                                                                                                                                                                                                                                                                |
| `state.profile({ player?, stat? })`                                              | A player's last profile (the owner's unless named), or one stat by dotted path                                                                                                                                                                                                                                                                                                                                                        |
| `state.profilePicture({ player? })`                                              | A player's profile picture (the owner's unless named, username or id): `{ player, picture, as_of, seen, shown, media }`, `picture` as last seen (none: shown none); none before a profile                                                                                                                                                                                                                                             |
| `state.stat({ player?, stat })`                                                  | A player's stat now (`xp`, `coins`, `location.code`, …): `{ value, exact, as_of }`                                                                                                                                                                                                                                                                                                                                                    |
| `state.ready()`                                                                  | Each of the bot's commands' readiness, for a shell player (D141)                                                                                                                                                                                                                                                                                                                                                                      |
| `state.commands()`                                                               | The bot's commands with their aliases and mechanics                                                                                                                                                                                                                                                                                                                                                                                   |
| `state.bot()`                                                                    | The bot's username, `LoreGameBot`                                                                                                                                                                                                                                                                                                                                                                                                     |

A ban is kept with when it ends, as the bot states it (Rome's clock; a date alone: the end of the
day), and is over when the bot serves the player again, which it does early at times, or when its
end passes: the state drops it at the next event, and `state.ban` may answer a ban that has ended,
which a reader checks against its clock. The owner's ban holds every command of the readiness
(`state.ready`) until it ends.

`loregame-state.banned` (`player`, `until`, `owner`) and `loregame-state.unbanned` (`player`,
`owner`, `reason`: `lifted` or `expired`) announce each change, for any player, from live news.

**The accumulo** is counted and heard at once. The state counts the owner's turns since it was last
emptied (`count`; `exact` once the bot's own counter, "Il tuo accumulo: 7/20", or a use has set it)
and keeps the bot's word apart: `ready` is true only when the bot said it is full (a turn's line, or
a counter at its maximum), never because the count says so, and `max` is the one the bot's counter
states (20 until then; the Stoccaggio skill lowers it, and is not read yet). Where the two disagree
it keeps the latest ten in `drift`, and announces each once: `count`, `early`, `late`, `lapsed`,
`not_ready`, `used_early` (docs/game-bots.md §6 says which is which). The bot's word wins: the
readiness unlocks `/accumulo` when the bot said it is full, never on the state's own count.

**Every player** whose turns the account reads is kept too, by their stable id once known, else by
username alone (`players`; the owner's included; docs/game-bots.md §6.1, §6.3): their name and level
in the game, their turns seen and those a "too soon" told of (played in their private chat, which
the account does not read), their rest, their accumulo and their trainings (`training`: those seen,
those a "too soon" told of, the last, and until when the next waits), their XP seen (`xp`: since
their last level-up, and their latest level-ups with the XP seen before each), their last profile
(`profile`: as the bot gave it, each line a stat, queried alone with `state.profile`) and their
**stats now** (`stats`: the profile's, moved by each command read since, each with whether it is
still exact and when it changed, queried with `state.stat`; the skills menu and the slots listed
move them too, and each player's `gear`, every item seen worn with its slot and level range, places
an item equipped). A new profile, menu or listing is checked against the stats held exactly: each it
says otherwise is kept in `stats_drift` and announced as `loregame-state.statsDrift` (`player`,
`owner`, `stat`, `expected`, `said`), then seeds them again (docs/game-bots.md §6.1). The parser
publishes them as `loregame.playerTurn`, `loregame.playerAccumulo`, `loregame.training`,
`loregame.levelUp` and `loregame.profile`, which needs the group edge to deliver every sender, as
the bans do. A player's turn carries the message id of their turn command (`message`) and of the
bot's answer (`answer`), so that another node can reply to it. An answer paired in order
(`loregame.accumulo`, `loregame.playerAccumulo`, `loregame.training`, `loregame.gift` and the
market's) that came more than a minute after its command carries `replayed: true` and the command's
time (`asked`): the bot replayed it after an outage, or stalled (docs/game-bots.md §5.15). Its event
is at the answer's time, when the bot applied it. In a group, an answer heard before its command
(the owner's own, typed by hand, may reach the account a few milliseconds after it) is held up to 2
s and 5 messages, and paired with a command heard then whose message id is smaller: its event is
still the answer's, in its chat and at its time, published as the command is heard.

`loregame-state.accumuloReady` (`count`, `max`, `via`: `turn` or `reading`), `accumuloUsed` (`turns`
since the last use, `exact`) and `accumuloDrift` (`kind`, `counted`, `said`, `max`) announce each
change from live news.
