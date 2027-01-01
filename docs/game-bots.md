# The game bots RegnoTron reads

Documented as of 31 Dec 2026. Besides NorelecBot ([game-rules.md](game-rules.md)), the game's group
has other game bots, each with its own game played one turn at a time. RegnoTron reads the turns of
two of them, @LoreGameBot and @EpicLorelecBot, in `modules/game-bots/`: their reply grammars
(`src/replies.ts`) and their parser plugins in `src/plugins/`. @InventoryBot's parser, the plugin
`inventorybot`, is [InventoryBotTron](https://github.com/djjeck/InventoryBotTron)'s, beside the
bot's grammar and protocol, and publishes its turns as `inventorybot.turn` events. Marks as in
[game-rules.md](game-rules.md): **[S]** stated, **[M]** measured, **[?]** unknown.

**Nothing here plays any bot.** RegnoTron's modules only read the bots' answers; they send no turn.
@pescaccia_bot, the group's fishing game, does not allow automation, and nothing here plays it.

## 1. The bots and their turns

Every game bot of the group answers `/avventura`, as its own command or as an alias of its main one,
so that a player of several games can play them all at once [S]. In the group, `/command@BotName`
plays a turn with that bot only [S]; in a direct chat with a bot, every message is a turn of the
player's own.

| Bot             | Turn command                      | What a turn's answer looks like                                                                                                                                                                                                                                      |
| --------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| @InventoryBot   | `/avventura`                      | One random item in a random sentence, naming the player: `@alice, … un ombrello sgonfio [C]!` (a rarity code in brackets, sometimes tags after it). Rarely the day's lucky adventure: `Complimenti @alice, questa e' l'avventura FORTUNATA del giorno! Hai vinto: …` |
| @LoreGameBot    | `/lore`, `/avventura` or `/l`     | A story, replying to the command, that ends in an item (`Hai ottenuto un'ancora di burro [B1]!`), in a fight lost (`Torni a casa dolorante e a mani vuote...`) or in the item lost (`L'oggetto si perde nello scontro...`)                                           |
| @EpicLorelecBot | `/rompimiilcazzo` or `/avventura` | A running count of the player's "rotture": `Complimenti 78, <display name>, mi hai rotto il cazzo 53 volte!` (the count may be negative, and lines of the day's event may come first)                                                                                |

Each parser names its bot's turn by the bot's own command, the others its aliases, in the order of
the table (`TURN_COMMANDS`, `modules/game-bots/src/replies.ts`; MegaBotTron1999's bot-os.md D140):
the bot's own command first, the shared `/avventura` after it, abbreviations last. Any of them, bare
or addressed, is the turn. The order is the owner's preference, which the shell's `player` follows
when two forms play as many turns: in the group the bare `/avventura` still wins whenever it plays
several bots' turns at once, and a bot ready alone gets its own command (`/lore`), not
`/avventura@LoreGameBot`.

@InventoryBot's sentence and item are not delimited, so its parser learns as it reads which is
which, and marks a gain whose item it had to guess (InventoryBotTron's README). The bots write some
accented letters decomposed ("e" and a combining grave for "è"), so the text is read in its composed
form (NFC).

## 2. Rests between turns

- **15 minutes** after a turn, for each of the three [M].
- **@LoreGameBot: 30 minutes after a fight lost** [M] (about 4% of its turns).
- **@LoreGameBot: a second turn within a minute** [M]: a turn command sent within a minute of a turn
  is answered at times as a turn of its own, not a "too soon": 24 times in Oct–Nov 2026, 22 of them
  an `/avventura`. The rest then runs from the second turn. Far more turns come within a minute of
  the last after an `/accumulo` the player sent between the two (291 of 315), which ends the rest
  (§5.2); an earlier count, 226 of 236 `/lore` after an `/avventura`, took those for second turns.
- A turn sent too soon gets the bot's "too soon", with the wait left, which the parsers read:
  - @InventoryBot:
    `Troppo presto, devi riposare ancora per 9 minuti e 29 secondi prima di poterti avventurare…`
  - @LoreGameBot: `Non è passato abbastanza tempo! Riprova fra 5 minuti e 3 secondi.` (it does not
    extend the rest)
  - @EpicLorelecBot:
    `Non è passato abbastanza tempo dall'ultima rottura! Riprova fra 14 minuti e 57 secondi.`
    (sometimes after a parenthesis)

Good etiquette is not to play a bot at its limit [S].

## 3. How the parsers tell the owner's turns

Each parser plugin (InventoryBotTron's for @InventoryBot) reads the direct chat between the owner's
account and its bot, and the group when its edge reads it too:

- **In the direct chat** every turn is the owner's, so the bot's first message after a turn answers
  it. An answer there that a parser cannot read is reported as drift.
- **@InventoryBot** does not reply to the command but names the player (`@username, …`, sometimes
  with a title after the name, and after `[W] ` when it announces the adventure to another group),
  so its drops are read in either chat when they name the owner. Its "too soon" names nobody, so it
  is read only in the direct chat.
- **@LoreGameBot** replies to the command and names nobody: a reply to one of the owner's turns is
  read in either chat.
- **@EpicLorelecBot** names the player by display name, so its count is read only in the direct
  chat; its "too soon" replies to the command, so it is read in either chat.

@EpicLorelecBot's count is a running total the bot states at each turn, not an item.

## 4. Not read, not played

- **@pescaccia_bot** does not allow automation [S]. RegnoTron has no parser for it and plays nothing
  there.
- **NorelecBot** is read by `modules/norelec/` over IRC ([bot-protocol.md](bot-protocol.md)), not by
  these plugins. It answers `/avventura` only in the group, where it tries to enter @TheConquister37
  ([game-rules.md](game-rules.md) §3.1); alone it is `/avventura@NorelecBot` [S].

## 5. @LoreGameBot's turn

The grammar of a reply to `/avventura`, `/lore` or `/l`, which `parseLoreGameBot`
(`modules/game-bots/src/replies.ts`) reads and the `loregame` plugin publishes as `loregame.turn`.
Measured [M] over some 49,600 replies to the three commands, in the private chat and in the group,
up to 17 Nov 2026. A reply, in order:

| Line(s)                                                       | What it is                                                                                                                                                                         | Seen in              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `Lore - <place> [<code>]`                                     | The place the turn took place in. The code is in the rarities' notation (`B1`, `M4`, `N1`); a place keeps its code. The name may hold emoji and spaces.                            | all but a "too soon" |
| `<story>`                                                     | Free text, one line or many, **written by players**: it may hold anything, the bot's own phrases included, so the parser anchors on the end.                                       | all but a "too soon" |
| `🔋 /accumulo pronto!`                                        | While the player's accumulo is full (§5.2), a line of its own after the story, set off by a blank line. A story may quote it, so the parser counts its copies.                     | some 2,600 turns     |
| `Durante il tuo cammino compare <enemy> [L<n>]!`              | An encounter: about one turn in nine. The enemy has a level; it may be named like an item, tags and all.                                                                           | 11% of the turns     |
| `Il combattimento inizia...`                                  | Opens the fight.                                                                                                                                                                   | each encounter       |
| `⚡️ <player> [L<n>] attiva il potere di <item> ⚡️!`           | One per equipped item whose power fires, before the fight's line.                                                                                                                  | 4% of the fights     |
| `<player> [L<n>] sconfigge <enemy> [L<n>]!`                   | The fight is won. The player is named by their game name and level, which the line gives and no other does.                                                                        | 2/3 of the fights    |
| ` Hai imparato qualcosa di nuovo... (+<n>)`                   | Ends a won fight's line, most of the time: the XP the win gives besides the turn's (§5.4).                                                                                         | 3/4 of the wins      |
| `<enemy> [L<n>] sconfigge <player> [L<n>]!`                   | The fight is lost, then `Torni a casa dolorante e a mani vuote...` (a rest of 30 minutes, §2).                                                                                     | 1/3 of the fights    |
| `Nessuno dei due sembra avere la meglio...`                   | A draw, then `L'oggetto si perde nello scontro...`: the item is lost.                                                                                                              | 1.6% of the fights   |
| `Hai ottenuto [<n>x ]<item> [(<a> - <b>) ]<rarity>[ <tag>…]!` | The gain. `<n>x` is how many (1 without); `(a - b)` follows an equippable item's name, two numbers whose meaning is unknown [?]; the tags are `[usabile]`, `[equipaggiabile 🗡]`, … | 72% of the turns     |
| `🎉 Congratulazioni, hai raggiunto il livello <n>! 🎉`        | A level-up, after the gain, then `Ottieni:` and a list of `> ` lines: `> <n> monete`, `> <n> punto /abilita` (`punti`) and items (`> 1 <item> [<rarity>]…`).                       | 110 turns            |

**A turn's answer is a photo** [M], its caption the reply above: all 737 of the bot's answers to a
turn in the one export that holds its photos (22–26 Oct 2026). The picture is the **story's**, not
the place's: 143 stories told over those days, each with its picture (140 always the same one), at
whatever place it was told; a turn that meets an enemy shows **the enemy's** instead (13 enemies,
one picture each, the same at every place). Of 211 turns at a place whose own picture is known, 16
showed it (stories that have none of their own, it seems [?]). So the state takes no place's picture
from a turn (§6.2), nor a story's from a turn that fought (it keeps no story's picture at all).

**The enemies are the players' guardians** (§5.13) [M: the live log, 18 Nov to 7 Dec 2026: 399
fights of 26 enemies, each named with its emoji and at one level; the 15 whose creation the state
knows, 291 fights, are named exactly as their outcome named them, at the level it gave]. So a turn
that fought shows the guardian's picture, which the state keeps as the guardian's (§6.7).

Besides these, a turn's reply may be:

- the "too soon" (§2), 25% of the replies, with its wait:
  `Riprova fra 4 ore, 8 minuti e 23 secondi.` (the units are separated by commas or by "e"),
  sometimes followed by a line of the bot's own;
- `Stai calmo maschio...` and `Non sei registrato!`;
- **cut off** [M]: the bot's reply is cut where Telegram cuts a caption, at 1024 characters, when
  its story is long (0.3% of the replies, the latest on 6 Nov 2026), often just before the gain, so
  that it ends in `Hai ott`. Its place and its fight, if they came first, are still read; its
  outcome is lost, and the parser reads it as `nothing` with the reason `truncated`.

**Not read**, and so reported as drift (P5): the bot's failures, which end no turn:
`Nessun oggetto nel pool!`, `Manda un'immagine valida!`, and JavaScript errors the bot leaks
(`Cannot read properties of …`); under 0.1% of the replies.

### 5.1 Bans

`Sei stato bannato fino al <date>.` [M] is the bot's answer to **every message** of a banned player,
not only to a turn: the replies in the exports (two players, Feb and Oct–Nov 2026) answer a `/lore`
or `/avventura`, a command of another bot (`/pesca`, `/take`) and a plain word in the chat alike. So
a ban is read off any reply of the bot:

- **The date** is `DD/MM/YYYY`, or `DD/MM/YYYY, HH:MM:SS`. It is read on Rome's clock [?], and a
  date alone as the **end of that day**: the bot answered with the ban through the day itself, so
  midnight cannot be its end.
- **The bot lifts bans early** [M], with no word: of the bans measured, most ended before the end
  they named (one by hours), and a player was served between two replies of the same ban. So the
  date is an upper bound, and a reply that is anything but a ban to a banned player ends their ban.
- **In private** the reply is the owner's. **In the group** it replies to the banned player's
  message and names nobody: the player is the sender of the message replied to, which the parser
  remembers as it hears (the last 5,000 messages), so it needs the group's chat edge to deliver
  every sender, not only the bot's and the owner's. A reply to a message it did not hear is no
  one's.
- **The owner's turn** answered with a ban is the outcome `banned` (with its `until`), declared a
  refusal (`reason: banned`, MegaBotTron1999's bot-os.md D98), not an `ok`; the state below holds
  the bot's commands until `until` (the shell's outbox holds nothing back, its D142).
- **The owner's readiness in `loregame-state`** (MegaBotTron1999's bot-os.md D141), which the
  shell's `player` asks before each command (`state.ready`), holds every command until the owner's
  ban ends: the state folds the owner's `loregame.ban` in, and lifts it on their `loregame.unban`.
  The player never sends into a ban, and plays again at its end, or when the bot serves the owner
  again. A `/genera…` flow of the owner's holds every command the same way, until it closes (§5.13).
- **`loregame.ban` and `loregame.unban`** are the parser's events for any player, each when a ban
  starts, changes or ends (a banned player's hundred replies are one `ban`): `loregame-state` keeps
  them (§6). The parser keeps the bans it knows across restarts.

### 5.2 The accumulo

`/accumulo` (`/acc` is two in three of its uses [M]) is unlocked at level 4. The bot's help says it
charges by one at each `/lore`, and that once full, `/accumulo` zeroes the rest of the next `/lore`.

- **The count** [M] follows the player's turns: over some 3,400 counters the bot gave, the rise
  since the last one equals the turns the player took in 99% of them. It needs **20 turns**, and
  fewer with the Stoccaggio skill of `/abilita` (`🔋 Stoccaggio … -N Accumulo massimo necessario`;
  19, 18 and 17 are in the exports). It does not stop at the maximum: a full accumulo keeps charging
  until it is used.
- **The turn's line**, `🔋 /accumulo pronto!`, is there from the turn that fills it, and on the
  turns after until it is used (97% of them [M]). It came on 15 Feb 2026, when the second 🔋 also
  left the bot's use message. It is a line like any story line, so it can be quoted: 53 turns carry
  it 33 or 34 times [M], which the bot never does, and a single copy can be quoted too (the cases
  the state's `drift` shows). The parser reads the line in a turn that has a place, and says whether
  it is `sure` (one copy). A turn cut off at Telegram's limit loses it with its ending.
- **The answers to `/accumulo`** are four, each the whole message:

| Reply                                                                                       | Means                                                         |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `Accumulo non ancora sufficiente!` and `Il tuo accumulo: <n>/<max>`, after a blank line     | Not yet: `n` of the `max` it needs                            |
| `La lore è già pronta!` and the same counter                                                | Refused: full, but the turn is not resting, so nothing to end |
| `🔋 IL TUO ACCUMULO SI ATTIVA! Ti senti di nuovo pronto per vivere una nuova storia! /lore` | Used: the rest is zeroed, the count starts again from 0       |
| `Devi essere almeno di livello 4!`                                                          | Under the level; the sentence is shared with other commands'  |

- **Whose answer it is.** In private it is the owner's. In the group, since 7 Feb 2026 [M] the bot
  no longer replies to the command: the answer is a message of its own that follows it, within 10
  seconds in 99.8% of 5,400 answers. The parser pairs each answer with the oldest command waiting in
  that chat, the way the bot answers them, on the bot's clock across an outage (§5.15) (a ban it
  replies to the command with ends that command's wait). It therefore needs, like the bans (§5.1),
  the group's chat edge to deliver every sender: it cannot tell an answer to the owner from one to
  another player when it does not hear the other player's command. The level gate counts only as an
  answer to the command.
- **`loregame.accumulo`** carries the owner's answers (`result`: `short`, `idle`, `used`, `locked`;
  `count`, `max`, `level`), as the parser's event; the turn's line is `accumulo` in the outcome of
  `loregame.turn`. `loregame-state` counts against them (§6).
- **Played by the shell's `player`**, bound to `loregame-state` (D141): the parser names
  `/accumulo`, with `/acc` its alias (one command, one state, D140), in its vocabulary, and the
  state declares its mechanics (D132, D137): unlocked by the bot's own line on a turn (not a pattern
  on the text, which a quoted story would match). **It is legal only while `/lore` rests** [M]: the
  bot refuses it otherwise ("already ready": all 10 such answers in the exports came with the turn
  free, the last in July 2026, and spent nothing, the accumulo used later with no turn between), and
  every one of the 1,446 uses it answered came while the turn rested but two, minutes after the rest
  the state predicted, a turn unseen as likely. So the state reports it not ready while the turn is
  free (`/lore is not resting: nothing to end`), and declares no effect for the player to derive a
  condition from: legal, the player plays it at once; illegal, it is not offered. A use is the
  success, and ends the turns' rest (the state's rule). **"Not yet" and the level gate hold it for
  no time:** each withdraws its unlock, and only the bot's line on a turn unlocks it again (a line
  comes only full, so at the level). The turns it lacks come when they are played, not on a clock; a
  guess at 15 minutes a turn held a full accumulo 5 minutes past its line. **A whole turn of the
  owner's without the line withdraws its unlock too** (one cut off, or quoting the line, says
  nothing): the bot's word that it is not full, whatever the state believed, so a use whose answer
  the account missed, or a start that knew nothing, never leaves it offered. The line is missing
  from 3% of the turns while full (above): such a turn holds it until the next line, a turn later.
  The owner's own answer, by hand or in the group, counts the same: the state folds
  `loregame.accumulo` into the readiness, a use ending the turns' rest. A player in the group
  (D139): the bot answers its `/accumulo` with a message of its own, so the parser's watch pairs it
  with the send the player tells it of (through the state), declares it the answer
  (`loregame.accumulo`), and the state frees the turn. **The shell's parser pairs it too**
  (MegaBotTron1999's D248): the parser's pairing gives it the send the watch paired, so the owner's
  answer in the group is `loregame.answer` (`command: "/accumulo"`, with its `answer`) as in
  private, the readiness records it, and a player sees it within seconds. Another player's answer
  before the owner's, the same words, is none of the owner's: the watch counts every player's
  command waiting.

**Not read yet**: Stoccaggio itself (the maximum is the one the bot's counter states, else the usual
20). The level is read off any level-up the parser can place (§5.4).

### 5.3 The training

`/allenati` trains the player once a day [M]: measured over 225 commands of the exports' players
(Oct–Nov 2026), in private and in the group.

- **Its wait is a day after the last success**, to the second: every "too soon" states the time
  left, and of the 99 that follow a training seen, 97 end within two minutes of a day after it, and
  the other two later (a training in private, which the account does not read); none sooner. The day
  is not a calendar one: a training at 15:30 allows the next at 15:30.
- **The answers**, each the whole message:

| Reply                                                                                      | Means                                                       |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `🏋🏼 Ti sei allenato nella palestra di <faction>! Hai imparato qualcosa di nuovo... (+<n>)` | Trained, in their faction's gym (+15 in the exports)        |
| `🏋🏼 Ti sei allenato! Hai imparato qualcosa di nuovo... (+<n>)`                             | Trained, with no faction (+10)                              |
| then `💪🏻 +<n> extra`, or a level-up (§5) after a blank line                                | A bonus [?] (7 of 118), and the level it reached (4 of 118) |
| `Non è passato abbastanza tempo dal tuo ultimo allenamento! Riprova fra <wait>.`           | Too soon: the wait left, written as the turn's (§5)         |

- **Whose answer it is.** The success is a message of its own, **not a reply**, in private and in
  the group alike (all 118), within two seconds of the command; "too soon" replies to it. So it is
  paired as the accumulo's answers are (§5.2): in private it is the owner's, in the group the oldest
  command waiting in that chat, which needs the group's chat edge to deliver every sender; the
  owner's is `loregame.answer` (`command: "/allenati"`) too, in the group as in private, the shell's
  parser pairing it with the same send (D248). Nothing in it says who trained.
- **`loregame.training`** carries every player's answer the parser pairs, the owner's included
  (`player`, `owner`, `result`: `trained` with `gym`, `learned`, `extra` and its `levelUp`, or
  `soon` with `retryMs`).
- **Played by the shell's `player`**, as the accumulo (§5.2): the parser names `/allenati` in its
  vocabulary, and `loregame-state` declares its mechanics, a cooldown of a day (`cooldownMin: 1440`)
  after each success. A training is the success; "too soon" holds it for the wait it states. The
  owner's training, by hand or in the group, counts the same: the state folds the owner's
  `loregame.training` into the readiness, and declares it the command's answer to the outbox; its
  `loregame.answer`, where it comes too, starts the same wait.

**What it gives** [M]: the `+<n>` is XP, kept for good (the profile's ⚔️, §5.4, §5.5): 10 without a
faction, 15 in a faction's gym. **The extra is part of it**: the skill 💪🏻 Calistenico raises what a
training gives (`+2 Forza extra dall'allenamento` a level, §5.6: "Forza" is the training's award,
not a stat of the player), and `💪🏻 +2 extra` says how much of the `+<n>` it added. Every training
with `+2 extra` gave 2 more than its kind without: 17 in a gym (5 of them), 12 without one (2); and
over every interval between the owner's profiles since October, a training rose their ⚔️ by its
`+<n>`, the extra no more.

### 5.4 Level-ups and XP

**A level-up** ends a message of the bot's: `🎉 Congratulazioni, hai raggiunto il livello <n>! 🎉`,
then `Ottieni:` and its list (§5). In the exports since October it ends turns and trainings alone,
but it is not tied to them: the parser reads it off **any** message of the bot's that ends in one,
whatever brought it, and publishes it as an event of its own, `loregame.levelUp` (`player`, `owner`,
`level`, `coins`, `skillPoints`, `items`, `other`, `message`). A level-up names nobody, so the
parser places it as it places the rest: in private the owner's; in the group the sender of the
message it replies to, whatever that message was; else the player whose training it paired (§5.3).
One it cannot place is no one's (none since October: all 21 placed [M]). The turn's and the
training's outcomes still carry the level-up they ended in, but the state reads it from
`loregame.levelUp` alone, so it is counted once.

**XP** [M] is the profile's ⚔️ (§5.5), measured over every interval between the owner's profiles
since October (25 of 25 exact), and again by `lore-check` over every player's profiles whose turns
were all seen (30 of 31; the one apart by a training's +15, in private):

- **a turn gives 1**, whatever it brings; **a fight won** gives its `+<n>` besides (none when the
  line has none); **a fight lost** takes 2 (the turn's 1 included, it costs 1);
- **a training** gives its `+<n>`, and not its extra (§5.3);
- a draw, and a turn cut off before its fight ends, are not measured yet.

**The levels** [M] are fixed: a player holds **53 × (level − 1)²** XP at the start of a level (0,
53, 212, 477, 848, 1,325, 1,908, 2,597, 3,392, 4,293, 5,300, …), and the profile's bar is the share
of the way to the next, to two decimals: exact in all 239 profiles since August 2026 (the season
before had other levels). The state counts the XP it sees each player gain and, at each level-up,
how much it saw since the one before; with a profile, it holds their total (§6.1).

### 5.5 The profile

`/info` and `/me` give the player's own profile, `/info <username>` another's [M]: 458 in the
exports (January–November 2026), every line read. Since August 2026 it replies to the command
(February to July, in the group, it was a message of its own); either way its first line names its
player, so the parser needs no pairing: any profile of the bot's, in any chat, is its player's. The
lines are read by what they say, not where they stand (the season before had the alignment first, no
⚔️ and no bar), and a line read as nothing is kept as `unread`:

| Line                                             | What it is                                                                                                                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `👤 <username>`                                  | The player, by username (the argument of `/info <username>`, in all 76 cases with one).                                                                                                                                                                |
| `👥 <company>`                                   | Their company; `Nessuna azienda` (before: `Nessun clan`), none.                                                                                                                                                                                        |
| `Livello <n> (<xp> ⚔️)`                          | Level and XP (§5.4); numbers in the thousands are written `4.614`.                                                                                                                                                                                     |
| `▓▓▓░░░░░░░ <pct>%`                              | The way to the next level (§5.4); its ▓ are the tens of the percentage.                                                                                                                                                                                |
| `Il Bene 😇`, `Il Male 👿`, `Il Neutrale 👤`     | Alignment.                                                                                                                                                                                                                                             |
| `Episodio <n>`                                   | The turns they took [M]: it rose by the owner's turns seen, exactly, in 24 of 25 intervals.                                                                                                                                                            |
| `<n> Ricette completate`                         | Recipes completed (since September 2026).                                                                                                                                                                                                              |
| `<n> ₭`                                          | Coins.                                                                                                                                                                                                                                                 |
| `Ossessionato da <item> x<n>`                    | An obsession, if any.                                                                                                                                                                                                                                  |
| `Armatura 🛡 - …`, `Amuleto 🩺 - …`, `Arma 🗡 - …` | Equipped (🥋 the armour's emoji before February): `(vuoto)`, empty; else the item and its level range, `(a - b)`, rolled when `/generaequipaggiamento` makes it, or `(n)`, a range of one (no range is ever written `(n - n)`: 3,736 seen, all a < b). |
| `<emoji> <skill> <I–V>`                          | The skills of `/abilita`, each with its level: 🎒 Sciacallaggio, 🎯 Ricercato, 🖌 Creatività, 🖌 Ispirazione, 🔋 Stoccaggio, 💪🏻 Calistenico.                                                                                                             |
| `🎭 Effetti`, then `  - <effect> (<time left>)`  | Effects, with the time left in the turn's words (§2); only "Neutralizzato" seen.                                                                                                                                                                       |
| `🎖️ Titoli`, then `  - <title>`                  | Titles: players write them, so they are kept as they are.                                                                                                                                                                                              |
| `Attualmente in <place> [<code>]`                | Where they are.                                                                                                                                                                                                                                        |

`👤 Configurazioni giocatore` (the settings) also starts with 👤, and is not a profile. What each
skill does, the `/abilita` menu says (§5.6).

**The profile is a photo** [M: both profiles in the account's raw log of 8 Dec 2026, 8 hours deep,
each a reply to the owner's `/info` in private: a photo, the lines above its caption, which the
connector gives as the message's text], its picture the player's profile picture, which a player may
change at any time [owner]. The parser reads the caption, and tells what the message carried; the
state keeps the picture (§6.1). Whether a profile can come without a picture (a player who has none)
is not seen yet [?]: the state records one so as none.

**`loregame.profile`** carries every profile the parser reads (`player`, `owner`, and each line's
value: `company`, `level`, `xp`, `progress`, `alignment`, `episode`, `recipes`, `coins`,
`obsession`, `equipment`, `skills`, `effects`, `titles`, `location`, `unread`), its message's id
(`message`) and what the message carries besides its text, as the connector says (`media`: `photo`,
the picture; none, nothing). The events logged before 0.69.0 carry neither [M: 150 in the live log,
18 Nov–8 Dec 2026].

### 5.6 The skills menu

`/abilita` [M] answers with a menu, always replying to the command (139 in the exports, every line
read): each skill a player may raise, those at no level too, then the points left to spend, and the
buttons to spend them:

```
🎒 Sciacallaggio II (2/5) +10% Probabilità di trovare oggetti rari
🖌 Ispirazione Ø (0/5) +0% Probabilità di trovare generatori
🔋 Stoccaggio I (1/5) -1 Accumulo massimo necessario
🎯 Ricercato Ø (0/5) +0% Probabilità di incontrare guardiani
💪🏻 Calistenico I (1/5) +2 Forza extra dall'allenamento

Punti disponibili: 1
```

A level a step each, the same in every menu since February: Sciacallaggio +5% (+10% in January),
Creatività, Ispirazione after it (September), +10%, Ricercato +6%, **Stoccaggio −1 to what the
accumulo needs** (§5.2), **Calistenico +2 to what each training gives** (§5.3, since October). `Ø`
is no level. A level-up gives the points (§5).

**A point is spent with the menu's buttons**, which the bot answers by editing the menu: no message
of its own, and nothing of the button pressed reaches the account. The parser follows the menu
through its edits (MegaBotTron1999's D144: a plugin asks for edits, which nothing else reads, as the
game ignores a command edited): each edit of a menu replying to a player's `/abilita` is that
player's menu now, at the edit's time [?] (built on a simulation: no edit was recorded, the exports
showing each message as it was last edited, so the menus they hold are the ones after the purchase).
Every other edit is ignored. A skill raised, as many levels as the points fell (a menu), or no more
than the points held (a profile, which does not show them, and then has them spent), is a purchase,
not a mismatch (§6.1): what the state does with an edit, and with a menu or profile when an edit was
missed (a shell before D144, the instance down).

**`loregame.skills`** carries every menu the parser reads, the player's whose `/abilita` it replies
to (in private, the owner's): each skill (`name`, `level`, `max`, `effect`: `value`, `unit`, `what`)
and `points`; `edited` for a menu as a button changed it.

### 5.7 `/equipaggia`

`/equipaggia <item>` [M] equips an item, in the slot it goes in, taking off the one there:
`Hai rimosso <old>!` then `Hai equipaggiato <new>!`, or the latter alone; an item worn already is
taken off (`Hai rimosso <item>!` alone). Without an item, the bot lists the three slots, as the
profile does (`Formato non valido! /equipaggia {oggetto}` and the slots). Its refusals change
nothing: `Non hai il livello necessario…`, `Non possiedi l'oggetto!`,
`L'oggetto non è equipaggiabile!`, `Hai già equipaggiato questo oggetto!`,
`Troppi oggetti trovati con quel nome (…)` and its list. Every answer replies to the command (64 in
the exports; the ones read, every line).

The answer names no slot and no level range: the state takes them from what it saw of the item (the
slot of the item it replaced; a profile or a listing that showed it worn; the owner's drop's tag,
`[equipaggiabile 🗡]`), and leaves the equipment not exact when it cannot tell (§6.1).

**`loregame.equipment`** carries every answer that changes or lists the equipment, the player's
whose `/equipaggia` it replies to (in private, the owner's): `kind` (`equipped`, with `item` and the
`removed` one; `removed`, with `item`; `listing`, with `equipment`). A refusal is not read: other
commands' answers share its words.

### 5.8 The inventory

`/zaino` and `/i` [M] list a player's inventory (546 in the exports, every line read but two "Stai
calmo maschio..."), replying to the command: the first page names its player, after the filter if
one was given (`/i <text>`, a part of the name: `Filtri attivi: <text>`), then an item a line:

```
bob, hai:
> un generatore di oggetti [X] [generatore] x3
> un mestolo (2 - 6) [M2] [equipaggiabile 🗡] x1
> una pigna [B1] x4
```

`<player>, il tuo inventario è vuoto!` for none. An equippable item's name ends in its level range
(§5.7); a name may run over several lines (players write them), the item ending at the line that
ends in its rarity, tags and count. The items come sorted [owner]: the generators, then by the
season's level whatever its faction, then the special ones, each by count, most first.

**Its pages.** A long inventory is paged: its ◀️ and ▶️ buttons turn the page, which the bot does by
editing the message, each button a 🔒 at the first and the last page [owner]; an inventory short
enough for one page shows no buttons at all [owner]; the text says nothing of its page, and only the
first names its player (the pages' length varies, 27 to 35 lines for a first page in the exports, so
the text cannot tell a full page from a whole list). A page is cut by lines, so a name running over
several lines may be cut between two pages (6 of the exports' listings). The parser reads every page
as it comes, the first from the message and each turned from its edit (MegaBotTron1999's D144), and
which page it is from its buttons (D145: the first has no ◀️, the last no ▶️; none at all, `[]`, is
one page, the whole list); a later page is the player's whose first page it follows, or whose
command it replies to.

**`loregame.inventory`** carries every listing and page the parser reads: `player`, `owner`,
`filter`, `items` (each `item`, `qty`, `rarity`, `tags`, `level`), `cut` (an item cut between this
page and another, not read), `page` (`first`, `last`, both for a listing without buttons; none when
its buttons are not known: an export, a shell before MegaBotTron1999 0.1.47), `message` (whose edits
its pages are), `edited`, and for an edit `sent`, when the message was first sent (ms).

### 5.9 The places

The game's places ("stagioni") ask a level and items to enter, consumed at the arrival [M]:

- **`/vai <place>`** moves (its answer replies to the command):
  `WOOSH! Sei arrivato alla Stagione <place> [<code>]!`, then, when entering took items,
  `Per entrare, hai consumato i seguenti oggetti` and the items, one each (91 of the 158 arrivals in
  the exports). Refused: `Non hai accesso a <place> [<code>]!` and the place's requirements. The
  place is matched among the exits of where one is alone, by any part of its name or code (the place
  one is at is none of them): any other is `Stagione non trovata!`, which changes nothing.
- **`/v`** says where one is: `Ti trovi nella stagione <place> [<code>]`, its requirements, then
  where one can go (`Puoi andare in:`, each place, `🔒` if locked to them) or
  `Nessuna stagione disponibile!`. The requirements
  (`Requisiti d'accesso (oggetti consumati all'arrivo)`, the level and the items) are read if there:
  no card in the owner's export of October–November 2026 carries them (every one goes straight to
  `Puoi andare in:`).
- **An arrival and a `/v` are a photo of the place** [M], their text its caption: the arrival and
  the three `/v` the exports hold photos of (two places) showed the place's picture, the arrival the
  same as the place's creation card (below).
- **A place's requirements**
  (`Requisiti d'accesso per <place> [<code>] (oggetti consumati all'arrivo)`, then `> Livello <n>`
  and the items, under `Ti serve:` and `Hai già:` in a refusal) are read wherever the bot states
  them: a refusal, an answer that changed them
  (`La modalità d'accesso alla stagione [<code>] è cambiata!`, a generator's; none in the owner's
  export of October–November 2026), and **the answer to `/requisiti <name>`** (alias `/req`), the
  block alone, split by what the asking player holds as a refusal's is (both lists are the place's
  requirements). `/requisiti` matches a place by a part of its name, not its code; any other query
  is `Elemento non trovato o utente non registrato!` (5 of the 9 in that export, `/req` one of
  them), which tells nothing and is not read. A place that asks no item lists its level alone
  (`> Livello <n>`). The parser names `/requisiti` among its bot's commands and the state declares
  it `interactive` (it needs a place's name): a shell `player` never plays it unless the owner ticks
  it. An item's name may run over several lines. A requirement may be a condition, not an item:
  `> Almeno un guardiano [generato da] [<code>]` (57 in the exports): **a guardian made at that
  place, by anyone**, with `/generaguardiano` and a `generatore di guardiani`, standing there. It is
  listed under `Hai già:` for every player once one is: the owner's refusals listed it so from their
  third day in the game, who never made one, and another player's months before their first; the
  first one made at a place turns `Ti serve:` into `Hai già:` for the next refused (a refusal for
  one from `N2`, one made at `N2`, the place entered two minutes later). Entering does not consume
  it. **A neutral place does not ask it of a faction's player**, there with a ticket: their refusals
  for `N2` listed its item alone, a guardian from `N1` made days before (`Il Neutrale`'s player was
  asked it). The guardians made are the enemies the players meet in their turns: in the bot's help,
  one turn in 10 meets an enemy, "generalmente un guardiano della fazione rivale", and a fight won
  gives two items and combat strength, a draw nothing, a fight lost doubles the next turn's wait
  (the skill Ricercato: "Probabilità di incontrare guardiani"). The making is confirmed by a button
  (`Stai per generare il guardiano <name>. Sei sicuro?`), then
  `La tua idea si materializza... hai generato il guardiano <name> [L<n>]!`, which replies to no
  command: not read. Every answer and block in the exports is read: 714 answers, 280 blocks, 859
  items.
- **The places are made by the players** (`/generastagione`, a name, an emoji, an image, then
  `Stai per generare la stagione <name>. Sei sicuro?`). **Its creation card** is the generator's
  outcome (§5.13), `La tua idea si materializza... hai generato la stagione <name> [<code>]!`, a
  photo of the image given [M: the one in the exports' photos], the earliest sight of the place's
  picture: a ladder's next step, its requirements at first a guardian of the step before (`N3`, made
  at `N2`). **Only a player of a ladder's faction standing on its highest step can make one, and the
  new place becomes that ladder's next step** [M]: the bot refuses anyone elsewhere with
  `Puoi generare una nuova stagione solo da [<code>]!`, naming the one place a season may be made
  from, and a faction not theirs with `Non puoi generare una stagione per questa fazione!`; all 10
  places made since the reset of 17 August 2026 were made by a player of that faction at the
  ladder's top step (two seen there by their turns minutes before, the others at the highest step
  they had been seen at), each its next step. The generators work in one's faction's places alone,
  none in a neutral one (`Non puoi generare oggetti in questa stagione!`, a ticket's player at
  `N1`). **The game was reset on 17 August 2026 at 19:21:17 UTC** (its second season): every place
  since is new, and `M7` was `Il laboratorio segreto di Kia 🧪` (asking 6 items) before it and
  `Il Paradiso 2 ⛅️` (entered with none consumed) after; each place is as last told.
- **A reset** is the admin's command, in the group, answered by two messages of the bot's: the
  question, `Stai per resettare TUTTO... Sei proprio sicuro di voler procedere?`, and, once
  confirmed, `Reset completato!`. The parser reads the second alone, the bot's whole message, in any
  chat it reads, as **`loregame.reset`** (`chat`, `message`, at its time; `playback` when replayed);
  the question is no reset. The export that holds the reset of 17 August was made on US Eastern
  time, its sagra's midnight announcements stamped 18:00:01: its `Reset completato!`, stamped
  15:21:17, is 19:21:17 UTC. The state takes it as the season's start (§6.1).
- **Requirements change unannounced** [M]: the game's help says that generated items may become a
  place's requirements as it goes on
  (`Le meccaniche di gioco cambiano automaticamente col tempo. Alcuni oggetti generati potrebbero diventare requisiti di accesso a una stagione specifica (luogo), …`),
  and nothing tells when one does: a generator's confirmation names the place an item is made for
  (`Stai per generare l'oggetto <name> per la stagione <place> [<code>]. Sei sicuro?`), not that it
  is asked there, and no message of the bot's in that export announces a change. A change is seen
  only in the next statement: a place's refusal listed a guardian alone, another four minutes later
  its item too; another's arrival consumed nothing, and its refusal the next day asked an item. So
  the state takes each statement, and each arrival, as the place's requirements now, the newer
  replacing the older; an item's name that speaks of a place, or what players write, is never taken
  for one. In that export, every place's requirements but `B1`'s and `N2`'s are told (a refusal, a
  `/requisiti` or an arrival); the evil ladder's `M3`–`M8` and `N1` only by arrivals, which tell no
  level.

**The rules of a move** [M], from every arrival in the exports with the player's place before it:

- **Entering a place takes its items, whichever way one comes**, up or down: every arrival since
  March 2026 whose place's requirements had been told in the 3 days before it consumed exactly those
  items, one each, guardians aside (41 of 41: 35 up, 6 down; three in February 2026, under older
  rules, did not). A move down is refused too, for the items one lacks. A requirements list older
  than that misleads: the items change as players generate (an item added for a faction's place at a
  season the game picks), so each place's are as last told, and an arrival tells them anew (what it
  consumed is what the place takes; nothing consumed, nothing).
- **A place's level:** a player whose profile level is below a place's step cannot enter it, up or
  down: a place of step N asks level N [owner]. Every place whose level was told asked its step's
  [M: 8 of 8 in the owner's export of October–November 2026], so a place whose level was never told
  (an arrival's alone) is taken to ask its step's.
- **The ladders:** the places are three ladders, the good's `B1`, `B2`, …, the evil's `M1`, …, and
  the neutral `N1`, …; each place leads to the step before and after it in its own (`/v`'s exits,
  every one in the exports), and some neutral places to the same step of the factions' ladders:
  since the reset, `N1` to `B1` and `M1`, and `N2` to `B2` and `M2`, listed from both sides; `N3` to
  `N2` alone (`B3` and `M3` list no `N3`). Before it, `M10` led to `N10`. A place a player may not
  enter now (its requirements not met, or a neutral one without the effect) is listed with `🔒`. **A
  sideways step takes its place's items as any other:** from `N10`, `M10` took its items (before the
  reset).
- **Three factions:** `Il Bene` (`B`), `Il Male` (`M`) and `Il Neutrale` (`N`, the profile's
  `Il Neutrale 👤`). A player of `Il Neutrale` climbs the neutral ladder as the others theirs, its
  items paid (`N2`, then `N3`), with no ticket; from `N2` the factions' `M2` and `B2` were listed
  locked to them (never tried).
- **Neutrality:** a faction's player enters the neutral ladder only while the effect `Neutralizzato`
  lasts (`N1` is listed locked otherwise, and open with it; from `N1`, they are shown their own
  faction's `B1` or `M1` alone, and `N2`). A `un biglietto neutralizzante 🎫 [X] [usabile]` (the
  shop sells it, 300₭) gives it, used with `/usa`:
  `<username>, prendi il biglietto ma ti sbriciola in mano! Aspetta, ti sta succedendo qualcosa di strano... perché hai perso colore?`,
  a message of its own, naming its player (23 in the exports). It does not move them: they go with
  `/vai`. It lasts **10 hours, and each ticket more adds 10** (two used a few seconds apart ended 20
  hours later; a profile's time left agrees). At its end, at the next whole minute, the bot tells
  the player alone, in private: `[N] Hai ripreso colore e sei stato buttato fuori dalla neutralità!`
  (4 of 4 of the owner's), and a player in a neutral place is back in their faction's: from `N1`,
  `B1` or `M1` (their next turn's place, every time). The `[N] ` is the bot's mark of a notification
  (a gift's, §5.10).
- **What a ticket was used for** (the 23 uses, 9 players): to enter `N1`, free, from `B1` or `M1`
  (its items none), and play its turns; and back and forth while it lasts (`N1` to `M1` and back,
  free both ways, before the end). Players went down their ladder to `M1` (one from `M10`), paying
  every step's items, to use one, and up again after, paying again. No ticket's player entered `N2`:
  the two who tried (one from `N1`, one straight from `M2`, a ticket used there) were refused it for
  its item alone (`una forchetta da surf 🥄 [N2]`). No player but one of `Il Neutrale` ever played a
  turn at `N2` or `N3`. So whether a step climbed on the neutral ladder is kept at the end (thrown
  out to `B2` from `N2`, its items unpaid) is not seen. Before the reset, the moves followed other
  rules: `M10` to `N10` free, a player at `N5` a month.
- **Not every move is in the exports:** a player may play in private with the bot, which the exports
  do not hold but for the owner's (one was at `N1`, then at `M6` 20 minutes later, no move seen).

**`loregame.travel`** carries a player's answer (the one whose `/vai` or `/v` it replies to): `kind`
(`arrived`, with what entering `consumed`; `here`, with the place's `requirements` and its `exits`;
`refused`, with the `requirements`, whose `met` is the guardians already made), `place`, and
`answer`, the answer's message id (its photo, §6.2). **`loregame.requirements`** carries any
place's: `place`, `level`, `items`, `guardians` (each a place's code) and `met` (the guardians
already made, where the block is split; the same for every player), and `message`, the bot's.
**`loregame.neutral`** carries a ticket used (`neutralized`, its player by the name the answer
gives) and the owner's neutrality ended (`restored`, heard in private alone): `player`, `owner`,
`kind`. A guardian made is read from its generator's outcome (§5.13). **Not read yet:** where a
player thrown out of a neutral place above `N1` lands (the state guesses the same step of their
faction's ladder).

### 5.10 Gifts

`/give` and `/dai` [M] send items, and **`/paga <n>`** coins [S: the bot's help, "Per ora i soldi si
possono ottenere solo livellando o ricevendoli da un altro giocatore con /paga"], each to the player
named or, the usual way, to the one whose message the command replies to (43 of the 45 coin gifts in
the exports, `/paga <username> <n>` the others):
`Hai inviato <n>x <item> [<rarity>] [<tag>]… a <username>!`, or
`Hai inviato <n> monete a <username>!` (one coin: `Hai inviato una moneta a <username>!` [M: live,
Nov 2026; the exports had none]), at times after `[N] ` (the bot's mark of a notification, §5.9).
The receiver is named as the giver typed them (an `@`, any case), or by their username. The answer
names the receiver, not the giver, and since August 2026 it replies to no command (all 209 since
then): the parser pairs it with the command waiting, as the accumulo's answers (§5.2), or with the
command heard a moment after it (§5.15: the owner's own, typed by hand, may reach the account after
its answer). Its refusals (`Formato non valido!`, `Oggetto non trovato!`, `Non possiedi l'oggetto!`,
`Elemento non trovato o utente non registrato!`, `Non hai abbastanza soldi!`, …) change nothing, and
are not read; each replies to its command (the 370 in the exports), which ends that command's wait,
so a later answer goes to the next command waiting, another player's, not to the refused one. **All
386 gifts answered in the group's exports are read**, 45 of coins (`/paga` is a gift's command); the
exports' 2 other `Hai inviato`, in private, are the owner's notices of two of them (below).

**Each side is also told in private** [M]: the giver `[N] Hai inviato …`, the same text as the
answer, and the receiver `[N] Hai ricevuto <n>x <item> [<rarity>] [<tag>]… da <username>!` (or
`<n> monete`, one coin `una moneta` [?]), the giver by username, seconds after the answer in the
group (2 s, in the owner's private export). So the owner hears a gift they give or receive in the
group twice, its answer there and its notice in private, and one given them in private once, its
notice. Whether the owner's own gift played in private brings a notice besides its answer is not
seen [?]; if it did, the rule below drops it. **The parser gives each gift of the owner's once**,
whichever of its messages it hears, in whichever order:

- A private `Hai inviato` that answers no command known to wait is the owner's, and a private
  `Hai ricevuto` is a gift to the owner from the player it names.
- An answer paired with its command and a notice that answers none tell the same gift when they
  agree on its way (the owner's to the same receiver, or another's to the owner), its item, rarity
  and quantity, or its coins, and come within a minute of each other: the second heard is dropped. A
  giver named alike is paired first (an export names the group's players by display name, the notice
  by username).
- Each message pairs once: two like gifts in a row are two answers and two notices, two gifts. Two
  answers never pair, each having answered its own command, nor two notices. A gift heard once is
  given; one whose two messages came more than a minute apart would be counted twice (none seen).
- Other players' gifts have no notice the owner hears, and are given as answered.
- The group's answer heard before the owner's own command (§5.15) is held and paired with it, so the
  gift is read from the group's answer (its chat and message) and the private notice that follows is
  its echo; only a notice heard before the group's answer is paired takes its place.

**`loregame.gift`** carries every gift the parser pairs, or the owner's notice of one, once: the
giver (`player`, `owner`), `kind` (`item`, with `item`, `qty`, `rarity`, `tags`, `level`; `coins`,
with `coins`), the receiver (`to`, `toOwner`; a notice received names the owner), from whichever of
its messages came first: its `chat`, and `answer`, the id of the bot's message it was read from (the
answer, or the owner's notice; `null` if the message had none). The state moves the items from the
giver's inventory to the receiver's, or the coins from the one's `coins` to the other's; the
receiver known whatever the case of their name.

### 5.11 The market

The "📈 Mercato Fazionario 📉" [M] quotes the companies the players make (`/creaazienda`: a name, an
emoji, 1.000 ₭) and run (a leader, up to 20 members, of any faction). A company is named as the
market writes it, its emoji included (`F.R.O.D.E. Capital Partners ⚖️`), and its leader renames it
at times: one took five names in ten days of September 2026 (`⚖️`, `✡️ ⚖️`, `🩲💼 ⚖️`, `📈 … ⏫ ⚖️`,
`⚖️` again), then kept one for months, a person's doing, not the bot's; no other was renamed. Every
message of the market in the exports is read (615: 372 updates, 142 markets, 54 investments, 27
withdrawals, 20 company pages):

- **An update**, a message of the bot's own: `📈 Mercato Fazionario 📉 aggiornato!`, then a line a
  company, `↗ <company>: <value> (<change>, <pct>%)`, its arrow the direction (`↗` up, `↘` down, `→`
  flat), the change since the update before. Every 6 hours, at the same hours of the bot's clock
  (Italy's: 22, 4, 10 and 16 UTC until the end of summer time, 23, 5, 11 and 17 after; 286 of the
  exports'); and out of turn when its developer asks (`/aggiornaborsa`, `/aggiornamercato`, 60; a
  player's is refused, "Questo comando è riservato allo sviluppatore.").
- **The market**, `/mercato` or `/borsa`: `📈 Mercato Fazionario 📉`, the same lines (or
  `Nessuna azienda quotata.`, and nothing more), then the asker's investments,
  `I tuoi investimenti`, a line each, `> <company>: <n> ₭ investiti, valore <n> ₭ (<pct>%)`, and
  `Totale investito`, `Valore attuale`; or `Non hai investimenti attivi.`
- **An investment**, `/punta` or `/investi` `<n> <company>`: `Hai puntato <n> ₭ su <company>.`,
  `Totale investito: <n> ₭ al valore iniziale <value>.`, `Ti rimangono <n> ₭.` One open a company:
  another is refused (`Hai gia' una puntata aperta su questa azienda!`). An investment is worth what
  is invested, times the company's value over the one it was entered at.
- **A withdrawal**, `/riscuoti` or `/ritira`: of a part or of one,
  `Hai riscosso <n> ₭ da <company>.`, `Incasso: <n> ₭ (<pct>%).`, and, for a part,
  `Valore rimasto: <n> ₭.`; of all,
  `Hai riscosso tutti gli investimenti dal 📈 Mercato Fazionario 📉.`, a line each,
  `> <company>: <n> ₭ investiti, incasso <n> ₭`, and `Totale ritirato`, `Incasso totale`.
- **A company's page**, `/azienda`: `Azienda <name> (<members>/<max>)`, `👑 <leader>`, `⚔️ <power>`,
  `👥 <n> membri`, a line a member, `- <faction> <player> [L<level>] (<power> ⚔️)`,
  `📈 Valore: <value>`, at times `Profilo: <profile>`. It names the company without its emoji.

None of the answers replies to its command: each follows it within seconds, and the parser pairs it
with the command waiting, as the accumulo's answers (§5.2); an update needs none. Their refusals
(`Quantità non valida!`, `Non hai abbastanza soldi!`, `Azienda non trovata!`,
`Troppe aziende trovate per …`, `Non hai investimenti in questa azienda!`, `Non sei in un'azienda!`)
change nothing, and are not read. Numbers are written with the bot's thousands (`1.341`),
percentages with a decimal point (`+9.25`).

**`loregame.market`** carries the values of every update and market listed, anyone's: `via`
(`update`, the bot's own; `forced`, one that answers its developer's command; `listing`) and
`quotes` (each `company`, `value`, `change`, `pct`, `direction`). **`loregame.investments`** carries
a player's open investments, as the market they asked for lists them (`positions`, each `company`,
`invested`, `value`, `pct`; and `total`); **`loregame.invest`** an investment (`company`, `amount`,
`invested`, `entry`, `coins`); **`loregame.cashout`** a withdrawal (`all`, and `positions`, each
`company`, `amount` of what was invested, `cashed`, and what is `left` there at its value, none when
all of it was taken): each with its `player` and `owner`. **`loregame.company`** carries a company's
page, whoever asked, its leader (`leader`) and its members (each `player`, `faction`, `level`,
`power`).

**Not supported**, as past the game's changes: the encounter of level 0 that ends in
`Ma non accade nulla...` (last seen on 3 Aug 2026), and the power line without its ⚡️ (March 2026).

The outcome the plugin publishes carries all this, as `Outcome` (`replies.ts`): a gain has its
`item` (without its count and its stats), `qty`, `rarity`, `tags` and `stats`; every outcome of a
turn has its `place`, its `fight` (`enemy`, `result`, `player`, `learned`, `powers`) and its
`levelUp` (`level`, `coins`, `skillPoints`, `items`, `other`) when the reply had them.

### 5.12 The shop

`/negozio` and `/shop` [M] list what the shop sells today (178 listings in the exports, August to
November 2026, every line read; `/store` is NorelecBot's, which @LoreGameBot answers only with a
ban, §5.1). The answer replies to the command (126 of the 133 bare `/negozio`, 49 of the 50 `/shop`;
the others are a listing edited into a purchase, below, and one answer missing), naming the player
who asked, then an item a line:

```
bob, oggi nel negozio:
- 🛒 un generatore di oggetti [X] [generatore] 100₭
- ✅ una pigna [B1] 200₭
- 🛒 un mestolo [M4] 400₭
```

- **An item's line** is `- 🛒 <item> [<rarity>][ <tag>…] <price>₭`, the price with the bot's
  thousands (`1.000₭`). A name may run over several lines (players write them), the item ending at
  the line that ends in its rarity, tags and price. The prices follow no rule measured [?]: an item
  of a rarity is sold at different prices on different days, and the generators' (`[X]`) differ by
  kind.
- **`✅` for `🛒`** marks an item the player who asked has already bought (29 listings): the list is
  otherwise the same for everyone.
- **A sagra day** (the bot's event): the answer starts with `bob, c'è la sagra <of something>!` and
  a blank line, then `oggi nel negozio:` and its list, of 10 items instead of 3. The bot announces
  the sagra in the group at midnight Italian time, as a message of its own,
  `È arrivata la sagra <of something>!` (11 in the exports, each at 00:00). Before 22 September 2026
  a sagra day's listing had 10 items without the sagra line.
- **The same shop for every player**, all day: on every day with several listings (48), they list
  the same items, `✅` aside, whoever asked and in whichever group.
- **It changes at midnight Italian time:** at each of the 75 day boundaries the exports cross, the
  last listing before midnight and the first after it differ (the closest, 23:59 and 00:01). It
  changed during a day three times (24 August, 10 and 12 September 2026: three generators' prices
  swapped, the whole list, an item's rarity), each by the bot's own data [?], not on a clock.
- **Ready again at midnight**: the parser names `/negozio` (`/shop` its alias) among its bot's
  commands, and the state declares it `resetsAt: 00:00 Europe/Rome` (MegaBotTron1999's D165). Any
  player's listing, read in any chat, counts as its use: the shop is the same for everyone, so the
  owner's own would tell nothing new until midnight. A shell `player` bound to the state plays it
  soon after each change, at its person's next sitting. The owner's `/negozio`, paired by the shell,
  is read as a success (`kind: 'shop'`; its items are `loregame.shop`'s).
- **Buying** is done with the listing's buttons [M]: the bot edits the listing into
  `bob, sei sicuro di voler comprare <item> per <price> ₭?` (7 listings were last seen so in the
  exports, which show each message as it was last edited), and the purchase itself sends no message.
  **A purchase is read from the listing's edits** (MegaBotTron1999's D144), live: a confirmation
  (the player, the item with its rarity and tags, the price), then the same message edited back into
  that player's listing, the item `✅` (`🛒`: cancelled, nothing bought). An export, which keeps
  each message as it was last edited, holds none of them. `/buy` is another bot's (a fishing game's,
  whose `Hai acquistato con successo …!` the exports hold once), not @LoreGameBot's.

**`loregame.shop`** carries every listing the parser reads, in any chat, whoever asked: `player` (as
the listing names them), `owner`, `sagra` (none on an ordinary day), `items` (each `item`, `rarity`,
`tags`, `price` in coins, and `bought`, the `✅`), `message`, the listing's, `edited`, and for an
edit `sent`, when the listing was first sent. `npm run lore-check` reads every one of the exports'
178 listings, over 76 days; the shop sold 35 items in them, 8 of them generators (`[generatore]`).
The sagra announced in the group (`È arrivata la sagra …!`) is not read: the day's first listing
names it. **`loregame.purchase`** carries each purchase read: `player`, `owner`, `item`, `rarity`,
`tags`, `price` and `qty` (1), with its listing's `message` and `sent`.

### 5.13 Generators and `/usa`

A generator (`[X] [generatore]`, sold at the shop, §5.12) is used by its command, as players type
it: `/generaoggetto`, `/generastoria`, `/generaguardiano`, `/generastagione`, `/generautilizzo`,
`/generaequipaggiamento` (equipment assembled), `/generablueprint` (a blueprint duplicated) and
`/generaricetta` (a recipe, §5.14) [M: every `/genera…` command of the season's exports the bot
answered is one of these eight; it answers no other, its players' misspellings and jokes included].
Each is a conversation of questions (`Inserisci il nome …`, `Seleziona una stagione.`, an emoji, a
picture, a script), which may end in a refusal (`Non possiedi l'oggetto!`, a name too long or short,
`L'oggetto esiste già!`, `Devi avere almeno <n> ₭!`, a level or faction not allowed), each a step of
its flow (below); then the bot asks to confirm what it is about to make, replying to the player's
command (so it is theirs), with a button; its question, `Sei sicuro?`, is on the same line or after
a blank one [M: an item's, live, 31 Dec 2026], and is read after any white space in all of them:

- `Stai per generare l'oggetto <name>[ per la stagione …]. Sei sicuro?`, `… il guardiano <name>. …`,
  `… la stagione <name>. …`, `Stai per generare una nuova storia che recita: …` (or
  `una storia [<code>] per <faction> …`,
  `Stai per aggiungere una storia per la stagione <place> [<code>] …`,
  `… per tutte le stagioni 🌍 …`, which names no code);
- `Stai per rendere usabile l'oggetto <name>. Questa operazione non può essere annullata e <what> …`
  (`<what>`, what it holds; a name may hold a full stop of its own, so it runs to that sentence);
- `Stai per assemblare l'equipaggiamento <name>. L'assemblaggio consuma il generatore e <n>₭. …`,
  the only one that costs coins beside its generator;
- `Stai per duplicare l'equipaggiamento <item> dal tuo inventario. …` (a blueprint; or
  `… un equipaggiamento assemblato …`, which names none).

**The outcome** is a message of its own, replying to nothing [M: every one in the exports], seconds
after the button: `La tua idea si materializza... hai generato <item> [<rarity>]!`,
`… il guardiano <name> [L<n>]!`, `… la stagione <name> [<code>]!`, `… una nuova storia [<code>]!`;
`Oggetto reso usabile con successo!` (or `Script installato con successo!`);
`Il tuo equipaggiamento prende forma... hai assemblato e ottenuto 1x <item>!`;
`Hai duplicato <item>!`. **A season's and a story's outcome is a photo** [M]: its creation card, the
image its player gave (the one season and the one story made in the export that holds its photos;
the story's is the picture its turns then show, §5); whether a guardian's is, no export tells [?]
(none of the 17 made since the reset is in it). It may end in a reward, `Hai ottenuto <n>₭!`; a
season made ends in `Tutti i generatori di stagione de <faction> … sono stati rimossi!`: every
season generator of that faction's players is gone. The parser pairs an outcome with the
confirmation it answers (`src/generators.ts`), one sent before it: by the name it repeats (an
equipment's or a blueprint's by the name it starts with), or, for a story or an item made usable,
which name nothing, by its words first: a story's of the place its outcome names (the code both
name), `Script installato …` a script's, `Oggetto reso usabile …` anything else's; of several, the
one whose button was pressed within the 10 seconds before (the bot edits the confirmation's buttons
away, then tells the outcome, within a second [M: live]), else the oldest waiting in its chat. One
of other words is taken only when no other waits, with a warning in the log. A confirmation waits 15
minutes. A player's new confirmation of a story or a use in the same chat replaces their earlier
one: the earlier was left or cancelled (`Operazione annullata.`, replying to nothing, names no one),
and its text is not the one made [M: of the season's 60 stories, the oldest alone credited 2 to
another player than the one whose confirmation came seconds before (one of another place, one behind
a player's earlier confirmation they had asked again), and gave 6 a text their player had left]. An
outcome nothing waits for, or whose confirmation replies to a message never heard, is published all
the same, of no player (`player` none) unless its flow tells them (below), with whatever its
confirmation said.

**An outcome whose confirmation no template reads** (the bot words its messages anew) is still its
player's, by their flow (`src/claims.ts`): the flow keeps the bot's answer it could not read
(`unread`, below), and awaits its outcome for 15 minutes as a confirmed one does. Of the flows of
the outcome's kind, last heard of in its chat, before it:

- **the one whose player typed the outcome's name** (a guardian's and a season's in two messages,
  the name and the emoji), or whose unread answer names it: a proof, a flow with no unread answer
  included, its confirmation never heard;
- else **the one whose unread answer's buttons went within the 10 seconds before**, as a
  confirmation read;
- else **the only one it could be**: its flow ends at an unread answer, and no other player is far
  enough in a flow of the same kind (one who sent nothing since their command, asked for words, is
  not). An unread answer replying to nothing counts only with no other flow of the kind there.

**Where two could be its author, it is of no one**: two who typed the same name; for a story or an
item made usable, one whose confirmation was read beside one whose was not, unless a button tells. A
player who typed another name than the outcome's did not make it, and a flow cancelled (the player's
own `/annulla` tells which, where `Operazione annullata.` does not), refused, begun anew or older
than that claims nothing. In the private chat every outcome is the owner's. One given by a proof or
a button carries the unread answer as its `confirmation`, else none; its `cost` and `text` are not
known. One not proven waits the 2 seconds below for a confirmation heard late.

**Telegram delivers messages out of order** [M: about one in ninety over 16 hours, a bot's answer
before the message it answers among them, by 1 or 2 ids and 159 ms at most]: within a chat the
parser goes by the messages' ids, across chats by their times, never by the order heard
(`src/order.ts`). An outcome whose confirmation, player or content is not heard yet is held up to 2
seconds for them, then published with what is known; a recipe's outcome waits so for its preview
(§5.14); an outcome read from history (`playback`) is not held. A step of a flow sent before the
flow's last one moves nothing back, and one replying to a message not heard is no one's, in the
group, until that message is.

Each generator used is one of its kind consumed (`un generatore di oggetti`, `… di storie`,
`… di guardiani`, `… di stagioni`, `… di utilizzi`, `… di equipaggiabili`, `… di blueprint`,
`… di ricette`). **A restart** loses nothing: the parser keeps in its store the confirmations and
the previews waiting for their outcome (`waiting`), each with its own 15 minutes; and the messages
an answer of the bot's may still be to (`flow-said`: each `/genera…` of the last 30 minutes, and
every message of a player whose flow is open or awaits its outcome, with what it carries, and the
bot's answers for a `/generautilizzo`), so that a prompt, a picker or a confirmation heard after the
restart is still its player's, and a content sent before it still known.

**`/usa <item>`** uses an item. Of the game's own, only two are consumed [M]: the neutrality ticket
(§5.9) and the moving box, `uno scatolone da trasloco 📦`, whose answer names its player and what it
held, an item a line (`bob, apri lo scatolone 📦 e trovi:` then `> <item>`…). An item a player made
usable (`/generautilizzo`) runs its script and stays, as many times as it is used.

Over the exports, `npm run lore-check` reads 730 confirmations (392 items, 156 stories, 72
equipment, 56 guardians, 36 made usable, 9 seasons, 9 blueprints) and 641 outcomes (the others
cancelled), every one paired with its player; and 47 boxes opened, every one read. Over this
season's alone (since the reset of 17 August 2026, the group and the owner's private chat, measured
on 3 Dec 2026): 444 confirmations (180 items, 104 equipment, 71 stories, 43 made usable, 29
guardians, 9 blueprints, 8 seasons) and 375 outcomes (164 items, 90 equipment, 60 stories, 25 made
usable, 21 guardians, 8 seasons, 7 blueprints), every one paired with its player, and 6 recipes
created of 6 (§5.14); each confirmation no outcome answered was cancelled, refused (a name taken,
coins lacking) or left. A creation made in another player's private chat with the bot is never seen:
its author is the amendment's (§6.4). **`loregame.generated`** carries each outcome: `player` (none
if not known), `owner`, `kind` (`item`, `story`, `guardian`, `season`, `utility`, `equipment`,
`blueprint`), `name`, `code` (an item's rarity, a guardian's level, a season's or a story's code),
`gained` (the item it gave: equipment assembled, a blueprint's copy; `item`, `rarity`, `tags`,
`level`), `reward` and `cost` in coins, and `removed` (the faction whose season generators went),
`tags` and `level` (an item made: what its outcome says after its rarity, its level range none if it
gives none), and `answer`, the outcome's message id (its photo, §6.2), with `media`, what that
message carries (`photo` for a season's or a story's picture; none for nothing); `confirmation`, the
message id of the confirmation it answers (a guardian's is a photo of it, the picture its player
gave, §6.7); and `text`, a story's, as its confirmation recites it: in quotes and a full stop before
its question [M: every one since the reset, 60 stories], `… che recita: "<text>". Sei sicuro?`, for
a new story (`Stai per generare una nuova storia …`) and one added to a place's
(`Stai per aggiungere una storia per <place> …`); the text as its player wrote it, lines and inner
quotes kept. An item made usable is named by its confirmation (`name`), its outcome naming none. An
item made usable's carries `what`, what it holds as its confirmation names it, in the bot's words
(`il messaggio`, `l'audio`, `lo script`, `la GIF`, `l'immagine`; none if it names none), and
`content`, its player's message the bot took as its content (below),
`{ chat, message, media, kind, text, file, url, output?, outputs?, unsure?, others? }`: `media` the
picture it carries (`photo`, `animation` a GIF, `file` a picture sent as a file; none for anything
else); `kind` what it is (`text`, one of the pictures', `audio`, `voice`, `video`, `sticker`,
`script` for a `.ts` file, whatever media type Telegram gives it, or `other`); `text` its words,
whole: a text's, or a file's or a picture's caption; `file` its file's name, media type and size
(its bytes are the state's to fetch, §6.9); `url` the page its link's preview is of; `output`, a
script's, the bot's message of its trial run (`Script compilato con successo! …`), whole, and
`outputs`, those of its other runs, each with its `message`. None if none was heard.
**`loregame.used`** carries each box opened: `player`, `owner`, `item` and `found` (each `item`,
`rarity`, `tags`, `level`).

**What an item made usable holds** is told by the messages of its flow, by their ids
(`src/utility-content.ts`):

- **The content is the message its player sent**, from any chat, **between the bot's last request
  for it** (`Manda un messaggio, una foto …`, or a refusal that asks again,
  `Errore durante la compilazione …`) **and the confirmation**, of the kind the confirmation names:
  `il messaggio` a text, `l'audio` an audio or a voice note, `lo script` a `.ts` file, `la GIF` a
  GIF or a video, `l'immagine` a photo or a picture sent as a file. The item's name, typed before
  the request, is never it; where the request was not heard, the first text after the request for
  the name is the name.
- **Of several that fit, the first after the request** is taken, as the bot takes one and asks for
  no more [?], `unsure`, the rest in `others`.
- **None that fits** leaves the content not known: the latest message of another kind, if any, is
  told as `content`, `unsure`, and `sought` says where the right one is to be looked for: `chat`,
  the ids `after` the request and `before` the confirmation, those of them heard, which are `not`
  it, and the trial runs heard (§6.9).
- **A trial run replying to the player's command is theirs.** The bot may tell a second one replying
  to nothing [M: live, 4 seconds after the first, the same script's]: it is of the flow of its chat
  that has a script; with several, each has it, `unsure`.
- **A message heard after the outcome was published**, within 5 minutes, that tells any of it
  otherwise is published as **`loregame.content`**: `chat`, `player`, `owner`, `kind`, `name`,
  `what`, `answer`, and `content` and `sought` as they are now, in place of the first.

**A `/usa` answered with a picture**: an item made usable that holds a picture answers the player's
`/usa[@LoreGameBot] <text>` with a photo and no caption, in reply to the command, in the group as in
private [M: a live sample of 8 Dec 2026: one in each chat; the group's edited about 5 seconds later,
still a photo with no text]. The answer names nothing: the item is known from the typed text alone,
which may be partial, as the bot matches it against the player's inventory.
**`loregame.usePicture`** carries each such answer, and each edit of it: `chat`, `player`, `owner`,
`typed` (the text after `/usa`), `command` and `answer` (the two messages' ids), `media` (`photo`,
`animation`, `file`, `preview`), `url` and `pending` for a preview, `edited` for an edit (at its
time), and `playback`. An answer of another kind (an audio, a text, a script's output) is none.

**A `/usa` answered with a text and a link preview** (MegaBotTron1999's D250): some items made
usable answer `/usa` with a text and a picture in one message: their script hides a link to the
picture in the text (a link on an invisible character, a zero-width space before the text), and
Telegram shows the link's preview, the picture, under the text. The connector reports the text's
media as a `preview`, with its page's `url` and whether it has a picture (`photo`), or that Telegram
had not built it yet (`pending`). Such an answer is a use with a picture, `media` `preview`, with
its `url` (none if not told), and `pending` while not built; one whose preview has no picture is
none, as a text is; so is one whose network does not tell the picture (the Bot API). **The bot gives
it as a message of its own, not a reply** [M: live, 10 Dec 2026: in the same second as the command,
in the group]: the parser's uses' watch (`src/uses.ts`, the parser's own pairing of the bot's
standalone answers, as the accumulo's, §5.2) pairs it with its `/usa`. Every player's `/usa` heard,
bare or `/usa@LoreGameBot`, in the group and in private, and the owner's told by a shell player,
waits; a reply to it (a photo, a refusal) ends its wait; a message of the bot's own whose preview
shows a picture, or may once built, answers **the one `/usa` waiting in its chat, sent at most 5
seconds before it** (`USE_WINDOW_MS`, real time). With several waiting there it is none's: the bot
answers a `/usa` in other ways too (a script's text, an audio), which never end its wait, so their
order tells nothing, and a picture given to the wrong item is worse than one missed. A `/usa` older
than the window does not wait: players send them in bursts [M: seven in under two minutes, live],
and the answers come in the same second as their command, so a wider window would often leave
several waiting, and their pictures missed. With none, in the group, it is held a moment for a
command heard late, the owner's own heard a few milliseconds after its answer (§5.2); in private it
is none's too. Each edit of a paired answer is its command's. One replying to the `/usa` is paired
by its reply, as a photo's. The `/usa` is not in the vocabulary, so never one of the owner's turns'
answers. Its text is read as any of the bot's texts, and is taken for no other answer: the grammars
read a message from its first character, here an invisible one. (A script's text that ended as one
of the bot's own answers, a level-up, could mislead the parser as any text answer could; none is
known.)

**Every step of every flow**, as `generatorStepOf` (`src/generators.ts`) reads the bot's message:
its `flow` (the command's kind; none for a format several flows share), its `step`, whether it
`ends` the flow in the bot's eyes, and whether it is the `outcome`. Measured on the exports (from
January 2026 to 3 Dec 2026, every season) and two live runs of 4 Dec 2026. **Replies to**:
_command_, the player's `/genera…`; _message_, the player's last message; _nothing_. Buttons are
known from the live runs only (an export keeps none): `[A]` is `Annulla ❌`, `[A·C]` `Annulla ❌`
and `Conferma ✅`. _Older_ marks a wording only earlier exports hold, read so that a backfill
replays them. Every text is read NFC: `lo script`'s confirmation writes `può` with a combining
accent.

| Flow               | Step         | Text                                                                                                                                                                                                                                                    | Replies to       | Buttons                                                                                             |
| ------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------- |
| every flow         | refusal      | `Non possiedi l'oggetto!` (no generator)                                                                                                                                                                                                                | command          |                                                                                                     |
| every flow         | refusal      | `Stai calmo maschio...`, the flood guard: the command is never read, and no flow starts or ends                                                                                                                                                         | command          |                                                                                                     |
| every flow         | refusal      | `Non sei registrato! …` (any command of a player not registered; older)                                                                                                                                                                                 | command          |                                                                                                     |
| every flow         | refusal      | `Devi avere almeno <n> ₭!` (equipment, recipe: after Conferma)                                                                                                                                                                                          | nothing          |                                                                                                     |
| every flow         | refusal      | `Devi essere almeno di livello <n>!` (a season, at its command; a story, after Conferma; other commands' answer too)                                                                                                                                    | command, nothing |                                                                                                     |
| every flow         | cancel       | `Operazione annullata.` (other conversations, `/creaazienda`, end so too)                                                                                                                                                                               | nothing          |                                                                                                     |
| several            | retry        | `La lunghezza del nome dev'essere superiore a <n> caratteri e inferiore a <n>! Riprova.` (item, guardian, season, equipment, recipe)                                                                                                                    | command          | `[A]`                                                                                               |
| guardian, season   | retry        | `Non puoi usare emoji nel nome! Riprova.`, `Manda solo emoji! Riprova.`                                                                                                                                                                                 | command          |                                                                                                     |
| guardian, season   | retry        | `Manda un'immagine valida!`                                                                                                                                                                                                                             | message          | `[A]`                                                                                               |
| utility, blueprint | retry        | `Troppi oggetti trovati con quel nome (<query>)`, then a line per item (`  - <item> [<code>]`)                                                                                                                                                          | command          |                                                                                                     |
| item, story        | picker       | `Seleziona una stagione.\nAttualmente selezionata: <place> [<code>].\nPagina <n>/<N>` (`Tutte le stagioni 🌍` for a story; older: no page line, or on one line)                                                                                         | command          | the places, one a row, `✅` the selected; `◀️` `▶️` (`🔒` at an end); a story's `🌍 Tutte`; `[A·C]` |
| item, story        | retry        | `Usa i bottoni qui sopra per selezionare la stagione.`                                                                                                                                                                                                  | nothing          |                                                                                                     |
| item               | prompt       | `Inserisci il nome dell'oggetto.`                                                                                                                                                                                                                       | command          | none                                                                                                |
| item               | retry        | `Manda il nome dell'oggetto!` (older)                                                                                                                                                                                                                   | message          |                                                                                                     |
| item               | confirmation | `Stai per generare l'oggetto <item> per la stagione <place> [<code>]. Sei sicuro?` (older: no season)                                                                                                                                                   | command          | not logged                                                                                          |
| item               | refusal      | `Non puoi generare oggetti in questa stagione!`                                                                                                                                                                                                         | command          |                                                                                                     |
| item               | refusal      | `L'oggetto esiste già!` (after Conferma)                                                                                                                                                                                                                | nothing          | none                                                                                                |
| item               | outcome      | `La tua idea si materializza... hai generato <item> [<code>]!\n\nHai ottenuto <n>₭!` (older: the place's new requirements after it)                                                                                                                     | nothing          |                                                                                                     |
| story              | prompt       | `Inserisci il testo della storia.`                                                                                                                                                                                                                      | command          |                                                                                                     |
| story              | retry        | `La lunghezza della storia dev'essere superiore a <n> caratteri e inferiore a <n>! Riprova.`                                                                                                                                                            | nothing          | `[A]`                                                                                               |
| story              | prompt       | `Vuoi aggiungere un'immagine alla storia? Manda una foto (max <n>MB).`                                                                                                                                                                                  | command          | `Salta immagine ⏭`                                                                                  |
| story              | retry        | `Manda una foto o tocca "Salta immagine".`                                                                                                                                                                                                              | nothing          | `Salta immagine ⏭`                                                                                  |
| story              | confirmation | `Stai per aggiungere una storia per <place> [<code>] che recita: "<text>". Sei sicuro?` (older: `… per la stagione <place> [<code>] …`, `… per tutte le stagioni 🌍 …`, `Stai per generare una storia [<code>] per <faction> …`)                        | command          | `[A·C]`                                                                                             |
| story              | refusal      | `Non puoi generare storie in questa stagione!`                                                                                                                                                                                                          | command          |                                                                                                     |
| story              | outcome      | `La tua idea si materializza... hai generato una nuova storia [<code>] per <faction>!\n\nHai ottenuto <n>₭!` (or `[🌍] per tutte le stagioni 🌍`; older: no faction)                                                                                    | nothing          |                                                                                                     |
| guardian           | prompt       | `Inserisci il nome del guardiano senza emoji.`, `Inserisci l'emoji del guardiano.`, `Manda un'immagine per il guardiano (massimo <n>MB).`                                                                                                               | command          |                                                                                                     |
| guardian           | retry        | `Manda il nome del guardiano!` (older)                                                                                                                                                                                                                  | message          |                                                                                                     |
| guardian           | refusal      | `Non puoi generare un guardiano per questa fazione!` (older)                                                                                                                                                                                            | command          |                                                                                                     |
| guardian           | confirmation | `Stai per generare il guardiano <name> <emoji>. Sei sicuro?`, a photo with this caption                                                                                                                                                                 | command          | `[A·C]`                                                                                             |
| guardian           | outcome      | `La tua idea si materializza... hai generato il guardiano <name> <emoji> [L<n>]!\n\nHai ottenuto <n>₭!`                                                                                                                                                 | nothing          |                                                                                                     |
| season             | refusal      | `Puoi generare una nuova stagione solo da [<code>]!`, `Non puoi generare una stagione per questa fazione!`                                                                                                                                              | command          |                                                                                                     |
| season             | prompt       | `Inserisci il nome della stagione senza emoji.`, `Inserisci l'emoji della stagione.`, `Manda un'immagine per la stagione (massimo <n>MB).`                                                                                                              | command          |                                                                                                     |
| season             | confirmation | `Stai per generare la stagione <name> <emoji>. Sei sicuro?`                                                                                                                                                                                             | command          |                                                                                                     |
| season             | outcome      | `La tua idea si materializza... hai generato la stagione <name> <emoji> [<code>]!\n\nHai ottenuto <n>₭!\n\nTutti i generatori di stagione de <faction> sono stati rimossi!`                                                                             | nothing          |                                                                                                     |
| utility            | prompt       | `Inserisci il nome dell'oggetto che vuoi rendere usabile.` (older: `… dell'oggetto da te creato che …`)                                                                                                                                                 | command          |                                                                                                     |
| utility            | retry        | `Non è stato trovato nessun oggetto non usabile con questo nome. Riprova.` (older: `… da te creato …`)                                                                                                                                                  | command          | `[A]`                                                                                               |
| utility            | prompt       | `Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.` (older: `Manda il file audio o dello script …`, `Manda il file dello script …`, `… senza argomenti.`) | command          |                                                                                                     |
| utility            | retry        | `Manda il file dello script in formato .ts!`, `… in formato .ts o un file audio!` (older)                                                                                                                                                               | message          |                                                                                                     |
| utility            | retry        | `Errore durante la compilazione dello script, riprova: <error>`, `Il file supera la dimensione massima [di caricamento ]di <n>MB! Riprova.`                                                                                                             | command          |                                                                                                     |
| utility            | progress     | `Elaborazione del file in corso...`                                                                                                                                                                                                                     | command          |                                                                                                     |
| utility            | progress     | `Script compilato con successo! Di seguito il risultato di esecuzione: <output>`                                                                                                                                                                        | command, nothing |                                                                                                     |
| utility            | confirmation | `Stai per rendere usabile l'oggetto <item>. Questa operazione non può essere annullata e <what> non potrà più essere modificat<o/a>. Sei sicuro?`, `<what>` what was sent: `il messaggio`, `l'audio`, `lo script`, `la GIF`, `l'immagine`               | command          | `[A·C]`                                                                                             |
| utility            | outcome      | `Oggetto reso usabile con successo!`, `Script installato con successo!`                                                                                                                                                                                 | nothing          |                                                                                                     |
| equipment          | prompt       | `Inserisci il nome dell'equipaggiamento.`                                                                                                                                                                                                               | command          |                                                                                                     |
| equipment          | confirmation | `Stai per assemblare l'equipaggiamento <name>. L'assemblaggio consuma il generatore e <n>₭. Sei sicuro?`                                                                                                                                                | command          | `[A·C]`                                                                                             |
| equipment          | outcome      | `Il tuo equipaggiamento prende forma... hai assemblato e ottenuto 1x <item> (<stats>) [<code>] [equipaggiabile <slot>]!`                                                                                                                                | nothing          |                                                                                                     |
| blueprint          | prompt       | `Inserisci il nome dell'equipaggiamento assemblato da duplicare.`                                                                                                                                                                                       | command          |                                                                                                     |
| blueprint          | retry        | `Non hai nessun oggetto con questo nome nel tuo inventario. Riprova.`, `L'oggetto non è equipaggiabile! Riprova.`                                                                                                                                       | command          | `[A]`                                                                                               |
| blueprint          | confirmation | `Stai per duplicare l'equipaggiamento <item> (<stats>) [<code>] [equipaggiabile <slot>] dal tuo inventario. Il blueprint verra' consumato. Sei sicuro?` (older: `… un equipaggiamento assemblato …`)                                                    | command          | `[A·C]`                                                                                             |
| blueprint          | outcome      | `Hai duplicato <item> (<stats>) [<code>] [equipaggiabile <slot>]!`                                                                                                                                                                                      | nothing          |                                                                                                     |
| recipe             |              | §5.14                                                                                                                                                                                                                                                   |                  |                                                                                                     |

The season picker is one message edited in place: each `▶️` or `◀️` an edit (`Pagina n/N`), a place
tapped an edit moving the `✅` and `Attualmente selezionata`, Conferma an edit of the same text with
its buttons removed; then the next step is a message of its own. An export keeps its last text
alone. While a flow waits for text **the bot takes the player's next message as its input, a command
too** (`/usa` sent at `/generautilizzo`'s content prompt is its content), **from any chat**: a flow
is the player's, not the chat's, and one started in private shows its refusals in the group, and the
reverse. And the bot is buggy: **a picker sometimes stays stuck**, `Usa i bottoni qui sopra …`
answering every message of its player's, in any chat, after its cancel, its outcome or a fresh flow,
for minutes to 62 hours (a restart of the bot cleared two at once; others stopped with no visible
cause).

**The parser follows every player's flow** (`src/flows.ts`), the player's across every chat the
account reads, by time:

- **It opens** when the bot answers the player's `/genera…` with a prompt or a picker (the recipe's
  picker replies to nothing: it is that of the player whose `/generaricetta` waits for its answer in
  that chat, within 30 minutes).
- **It closes** on the confirmation (from then on the bot answers their commands as commands: a
  confirmation left unanswered is simply left [M: 28 left, the player's next commands answered
  normally]), an outcome, an ending refusal, `Operazione annullata.`, or an answer to any command of
  theirs that is no step of a flow (direct proof they are free). One to their `/genera…` in no
  format known closes it too, but may be its confirmation: the flow still awaits its outcome
  (above).
- **It reopens** when the bot answers a message of theirs with a retry (`… Riprova.`,
  `Usa i bottoni qui sopra …`, `Manda …`): a stuck picker, whatever the bot did before. A flow
  reopened by a refusal several flows share keeps the flow the player had last.
- **An answer to a command that is no `/genera…` is that command's**, never a step that opens a flow
  or moves it on (a prompt, a picker, a retry, a script's `progress`), unless the player's flow
  waits for input and took the command as its input; as any answer to a command, it frees them. A
  `/usa` whose text names several items is refused in reply to it,
  `Troppi oggetti trovati con quel nome (…)` and the items, the text of `/generautilizzo`'s and
  `/generablueprint`'s retry: read as a retry, it would reopen a flow the player is not in, and
  every command of theirs would become its input, their next `/usa` waiting for no answer (its
  picture lost, §5.13) and their turns not counted as sent. A genuine retry replies to the flow's
  `/genera…` (`Troppi oggetti …` to `/generautilizzo`) or to the player's input while the flow waits
  for it, or to nothing (a stuck picker), and is the flow's.
- **While it waits for input** (open at a prompt, a picker or a retry; not at a script's `progress`,
  nor after the confirmation, when the bot answers commands as commands), **a command the owner
  sends is the flow's input, not a turn**: the parser does not publish it as `loregame.sent`, so the
  readiness never counts it, no answer of the bot's pairs with it, and no watch waits for its answer
  (the accumulo's, the training's, the gifts', the market's). Live, the owner's `/avventura`, typed
  in the group while their private flow waited for an item's name, became the name. A player's send
  in that state (`actions.sent`), which the hold (§6) should have stopped, is treated the same, with
  a warning in the log. Another player's commands are unchanged.
- A message of the bot's replying to a player's message is theirs; in private, the owner's. **One
  replying to nothing**, in the group, goes to the flow it can continue: a retry to the player who
  wrote in that chat in the 10 seconds before (theirs, if one of those who wrote has an open flow it
  fits; else the one who wrote, reopened); a picker to the player whose `/genera…` of its flow waits
  there, else to the flow at its picker there (the recipe's shown again under what the bot says of a
  name typed, §5.14: to the player who wrote there just before, never to one who waits for their
  first); a cancel to the flow open or awaiting its outcome there; an outcome or a refusal after the
  button to the flow awaiting it there, two told apart by the name their confirmation gave, or by
  the words of an item made usable's; a script's trial run to the flow that has a script; each
  within 30 minutes of the flow's last step. **One that several flows could continue is ambiguous**:
  none is chosen, and the Flows check counts it (`tools/lore-check`).
- **`loregame.flow`** is published for any player, only when their flow opens or closes, never at
  each step, as the bans are: `chat` (the bot's message's), `player`, `owner`, `open`, `flow`
  (`item`, `story`, `guardian`, `season`, `utility`, `equipment`, `blueprint`, `recipe`; none when a
  shared refusal reopened a flow never known), `step` (the step that opened or closed it; none for
  an answer to a command that is no step), `message` (the bot's message's id) and `playback`.
  **`loregame.flowRefused`** is published at each refusal of a player's flow, one that ends it
  (`refusal`) or keeps it open (`retry`), after its confirmation too, where no flow opens or closes:
  `chat`, `player`, `owner`, `flow`, `step`, `text` (the bot's message, whole), `message`,
  `playback`, `reason` (`src/refusals.ts`: `item`, `coins`, `level`, `length`, `several`, …), the
  amounts it names (`coins`, `level`, a text's `min` and `max`, a file's `mb`, a season's `place`,
  the `query` many items match and those listed, `items`, each `item` and `rarity`), `command`,
  whether it answers the `/genera…` itself, and `cost`, the coins their confirmation said it costs.
  One several flows could be refused by names no `player`, and each it could be of in `among`. **An
  answer in a flow in no format known** is published too, its `step` `unread`, and, its player
  known, its text without what they typed since their command nor anything in quotes, a story's cut
  where the bot recites it (`shown`): one replying to a player's `/genera…`, or to their input while
  their flow is open, theirs; one replying to nothing, of a format the parser reads nowhere
  (`isKnownFormat`, `src/formats.ts`), while a flow confirmed in that chat may be refused or the
  player of an open one has just written there (in private, the owner's), of no `player`, each it
  could be of in `among`: nothing says that it is a refusal, only that it may be. The parser keeps
  the flows across a restart (its store's `flows`), as it keeps the bans; `loregame-state` keeps
  them and holds the owner's commands while theirs is open (§6).

Over the exports (`npm run lore-check`, every season, measured on 4 Dec 2026), the **Flows** check
reads every message of the bot's in a `/genera…` conversation: 1,207 `/genera…` commands, 4,594
messages of their conversations, **none unrecognised** (and one JavaScript error the bot leaked
answering a flow's input), 105 replying to nothing that two flows or more could continue (ambiguous:
77 of them a recipe picker's refusal), 1,112 flows opened (the owner's 93) and 1,083 closed (813 by
their confirmation, 162 cancelled, 103 by an answer to a command, 5 by a refusal).

### 5.14 The recipes

A recipe takes items and gives one. Each answer names its player (`@<username>`), and replies to
nothing [M: none of the exports' does]:

```
@bob, ecco le ricette a tua disposizione:
- La zuppa del lunedì [L2] [manca 2]
- Il razzo a pedali [L1] [*]

Scrivi /ricetta <nome ricetta> per vedere quali oggetti ti mancano per una certa ricetta!
```

- **`/ricetta`** lists the game's recipes (or `Nessuna ricetta creata finora.`), **the whole
  catalogue, the same for every player** [M: every list of the owner's export of October–November
  2026 names every recipe there was then, 11 at its end]: each one's level, `[L<n>]`, and
  `[manca <n>]`, how many items they lack, the lines its answer lists as lacking [M: 34 of 34]; or
  **`[*]`, a recipe they have made already** [M], listed after the others, in place of how many they
  lack (24 in that export: every player seen making a recipe had it starred in their next list, 5 of
  5, and none seen making one lacked the mark after; `[manca 0]`, all held, is not it). The profile
  counts the recipes made (`<n> Ricette completate`), not which.
- **`/ricetta <name>`** (any part of a name) answers what a recipe lacking something lacks, then
  what is held of what it takes, each with the player's whole count (`Mentre hai già:`, absent when
  nothing is), an item a line as in an inventory (§5.8):
  `@bob, per fare la ricetta <name> ti mancano:`, `- <item> [<rarity>][ [<tag>]…] x<n>`. No item is
  listed as both [M]. A name no recipe has: `Ricetta non trovata!`.
- **A recipe made** is the same command with nothing lacking: `@bob, prendi in mano:`, the items it
  takes, each with its count, a story (`e …`), and `Ottieni: <item> [<rarity>]!`. **A recipe takes
  exactly one of each of its ingredients** [owner], so that count is always 1. It costs nothing and
  names no recipe [M: 7 of 7]. A recipe can be made again (one player made one twice in six
  seconds). `/generaricetta` creates a recipe: an ingredient menu, edited in place as its buttons
  are pressed (ending `Ingredienti confermati (n/7).`, a step of its flow, below), three prompts
  (the product's name, the recipe's, its description), then a **preview** replying to the command,
  which may be edited too: `/ricetta <name>`, then a recipe made's shape (`@<p>, prendi in mano:`,
  the ingredients, the description `e …`, `Ottieni: 1x <product> [L<n>]!`) and `Costo: <c>₭` (always
  5·n·(n+1) for n ingredients [M]), then maybe a text, read and left out:
  `⚠️ Questo oggetto diventerà un requisito d'accesso per la stagione <season> [<code>]!` [M: live,
  31 Dec 2026], a requirement to be, that the place's own then tell (§5.9). Its **ending**:
  `La tua idea si materializza... hai creato la ricetta <name>! Hai consumato <c>₭.`, or
  `Devi avere almeno <c> ₭!`, a cancellation, or nothing (its buttons expired). The parser keeps
  each chat's previews, the last version of each, and at an ending of the same name and cost, sent
  after it (by their ids: a preview may be edited in its ending's second) within 15 minutes,
  publishes `loregame.generated` of kind `recipe` (`name`, `code` its level, `text` its description,
  `gained` the product, `used` the ingredients, `cost`, `confirmation` the preview's message id), by
  the preview's `@<p>`: never by whoever answered the prompts, which in the group the bot sometimes
  took from another player. A recipe made later recites its description exactly (§6.6).

**`/generaricetta`'s steps**, as §5.13 reads every flow's (its flow rules there; the shared refusals
and the cancel too):

| Step         | Text                                                                                                                                                                                                                                                                                                                                                                                                                        | Replies to | Buttons                                                                                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| picker       | `Seleziona ingredienti per la ricetta`, `Filtro attivo: <filter>` (since 29 Nov 2026), `Selezionati: <n>/7 (minimo 3)`, then `Ingredienti selezionati (per tier):` and a `▫️ <item> [<rarity>][ [<tag>]…]` line each, the item's name whole [M: 58 of 58], `⚠️ Limite massimo di oggetti [L<n>] raggiunto`, `Pagina <n>/<N>`; with a filter set, possibly `Nessun oggetto selezionabile in questa pagina.` and no page line | nothing    | up to 8 items, `▫️ <item>` (`✅` once selected, a long name cut at `...`), `◀️` `▶️` (`🔒` at an end), `Filtra livello 🔍`, `Resetta filtri 🔄` (with a filter set), `Conferma ingredienti ✅` (once 3 are selected), `[A]` |
| picker       | `Filtra ingredienti\n\nScegli una categoria:`: the picker's edit at `Filtra livello 🔍`                                                                                                                                                                                                                                                                                                                                     | nothing    | the two ladders other than the player's own, among `Il Bene 😇`, `Il Male 👿` and `Il Neutrale 👤`; `Creabili [L<n>] ⚒️`; `⬅️ Indietro`                                                                                     |
| picker       | `<category>\n\nScegli un filtro:`, then `Pagina <n>/<N>` or not: the picker's edit at a category, `<category>` its button's label, a line ending in its emoji                                                                                                                                                                                                                                                               | nothing    | places (`<place> [<code>]`) or `[L<n>] ⚒️`, `◀️` `▶️`, `⬅️ Indietro`                                                                                                                                                        |
| picker       | `Ingredienti confermati (<n>/7).`: the picker's edit at `Conferma ingredienti ✅`, its buttons removed (an export keeps it as the picker's text)                                                                                                                                                                                                                                                                            | nothing    | none                                                                                                                                                                                                                        |
| retry        | `Usa i bottoni qui sopra per selezionare gli ingredienti.` (a stuck picker's, in any chat)                                                                                                                                                                                                                                                                                                                                  | nothing    |                                                                                                                                                                                                                             |
| prompt       | `Inserisci il nome dell'oggetto che verrà creato.`                                                                                                                                                                                                                                                                                                                                                                          | command    |                                                                                                                                                                                                                             |
| retry        | `La lunghezza del nome dev'essere superiore a <n> caratteri e inferiore a <n>! Riprova.`                                                                                                                                                                                                                                                                                                                                    | command    | `[A]`                                                                                                                                                                                                                       |
| prompt       | `Inserisci il nome della ricetta.`                                                                                                                                                                                                                                                                                                                                                                                          | command    |                                                                                                                                                                                                                             |
| retry        | `Manda il nome della ricetta!`                                                                                                                                                                                                                                                                                                                                                                                              | nothing    |                                                                                                                                                                                                                             |
| prompt       | `Inserisci la descrizione della ricetta.`                                                                                                                                                                                                                                                                                                                                                                                   | command    |                                                                                                                                                                                                                             |
| retry        | `La lunghezza della descrizione dev'essere tra <n> e <n> caratteri! Riprova.`                                                                                                                                                                                                                                                                                                                                               | command    | `[A]`                                                                                                                                                                                                                       |
| confirmation | its preview: `/ricetta <name>`, `@<username>, prendi in mano:`, `- <item> x<n>` a line, `e <description>`, `Ottieni: 1x <item> [<code>]!`, `Costo: <n>₭`                                                                                                                                                                                                                                                                    | command    | `[A·C]`                                                                                                                                                                                                                     |
| refusal      | `Devi avere almeno <n> ₭!` (after Conferma)                                                                                                                                                                                                                                                                                                                                                                                 | nothing    |                                                                                                                                                                                                                             |
| outcome      | `La tua idea si materializza... hai creato la ricetta <name>! Hai consumato <n>₭.`                                                                                                                                                                                                                                                                                                                                          | nothing    |                                                                                                                                                                                                                             |

**What a creation takes of its author** [M: listings before and after, five creations for the
generator, three for the ingredients, Dec 2026]: one `un generatore di ricette` and the coins of its
cost. **Its ingredients are not consumed**, nor asked of the author: they are what the recipe takes
when it is made, and a listing right after shows them held as before. Nor does the author receive
the product: the `gained` of a recipe's `loregame.generated` is what the recipe makes, never
something its player was given.

The picker's `Filtra livello 🔍` opens its filter menus, edits of the same message (seen live on 4
Dec 2026): the categories, then a category's filters; a filter chosen edits it back into the picker,
filtered. None is in the exports, which keep a message's last text alone. The parser reads them as
the picker's states: the category's label is any line ending in an emoji and starting with a
capital, so a ladder seen later is read too.

**A name typed in place of a button** has the bot show the picker anew under what it says of the
name [M: live, 31 Dec 2026]: `Oggetto non trovato!`, or
`Aggiunto <item> [<rarity>][ [<tag>]…] (<n>/7).`, a blank line, then the picker whole. It is the
picker, whatever that first line says.

**The items the picker names** (`src/ingredients.ts`): it lists the game's items, those nobody has
owned yet included, so the parser publishes them as **`loregame.ingredients`**, whoever's the menu
is (it replies to nothing, and names no player), at its first message and at each edit: `chat`,
`items` (each `item`, `rarity`, empty where not told, and `tags`, none where not told), `message`,
`edited`, for an edit `sent` (when the menu was first sent), and `playback`. An item its message has
told already is left out, and an edit with no other publishes nothing, so pages turned back and
forth cost no event. **Its `page`** says which it shows: `number` and `of` (`Pagina <n>/<N>`; 1 of 1
where there is no such line, if it lists an item and no button turns the page), its `filter` as
written, how many items are `selected`, and the names its buttons `cut`, without their dots; none
where any of it is not told (an export, which has no buttons). A page with nothing selected, under
no filter or one rarity's, is published the first time it is shown, every item of it told again, and
once more if it changed, its look starting anew (§6.11).

**What the picker lists** [M, live menus, Dec 2026]: the game's items, but for some it never tells
of.

- **No equipment** (`[equipaggiabile …]`: 0 of 112).
- **None of the items of its player's own faction.**
- **None of `L2` and above** while its text says `⚠️ Limite massimo di oggetti [L2] raggiunto`; and
  once some are selected, others may be hidden.
- **None of the game's own items of rarity `X`**, though it lists players' items that happen to be
  `X` (2 in a whole menu of 22 pages): no `un generatore di …`, `uno scatolone da trasloco 📦`,
  `un biglietto neutralizzante 🎫`, `un sacco di Kiocoins 💰` nor `una pietra kiosofale 🧿`. Whether
  it lists every item of the other special rarities (`R+`, a letter alone, §6.6) is not measured
  [?].
- **Everything else of a ladder's or a craft's rarity it lists any of.**
- A label longer than about 57 characters is cut, its rarity with it at times. A name's line break
  is one on its button too.
- **A menu of one page** (a filter's, at times) has no `Pagina` line, and no `◀️`, `▶️` nor `🔒`.

- **From a selected item's line:** its name, rarity and tags, all told. A line that does not end in
  them is not read.
- **From an item's button** (`▫️` or `✅` before it; no other button has either there): its name,
  and its rarity and tags where the label ends in them. **A label that ends in `...` is never
  read**: a cut name is no item's, and one that ends so by itself cannot be told from it. Its item
  is read once selected, from its line. A label that tells no rarity takes the active filter's,
  where `Filtro attivo` names exactly one code (`[M2]`, `[L1]`; the exports show `Nessuno` alone),
  else none; its tags are not told.
- **Without buttons** (an export), the selected items' lines alone are read. An edit made while the
  instance was down is not heard.

Over the exports, `npm run lore-check` reads all 53 lists, 34 answers and 7 recipes made; the game
had 4 recipes, and each one made is known by the items it took. **`loregame.recipes`** carries a
list: `player`, `owner`, `recipes` (each `name`, `level`, `lacking`, none for `[*]`, and `starred`).
**`loregame.recipe`** carries an answer: `player`, `owner`, `name`, `lacking` and `held` (each
`item`, `qty`, `rarity`, `tags`, `level`), and `message`, the bot's. **`loregame.recipeMade`**
carries a recipe made: `player`, `owner`, `used` (each as above), `made`, its `story`, the
paragraphs between what it took and what it gave (`e …`), as written, and `answer`, the bot's
message id.

### 5.15 Outages and replays

@LoreGameBot goes down often [M], for minutes to days, until its machine is restarted: it stops
answering, and says nothing. When it comes back it answers every message it missed, in private and
in the group, as if all had been sent that instant, so its flood guard answers most of them with
`Stai calmo maschio...`, the players who kept retrying most of all. Measured on the group's exports,
Aug–Nov 2026:

- **Live, it answers at once:** of ~19,300 commands it answers with a reply, half within 1 s, 98%
  within 2 s. About 1% are never answered, outages or not.
- **An outage is silence:** nothing at all, for 2 minutes to 14 hours in that span (two of about 14
  hours in October). Short stalls, of minutes, end the same way as long outages.
- **The replay keeps the order:** 428 replayed replies across three replays, none out of order, each
  replying to the command it answers, up to 13 hours late.
- **A replay may come in bursts with silence between:** one outage replayed 54 messages, went silent
  for 3 hours more, then replayed 326.
- **The flood guard dominates a replay:** 282 of 307 replayed answers in one burst, to 10 players.
  Outside a replay it is an ordinary refusal (`reason: calm`).
- **The bot applies a replayed command when it answers it**, as if just sent: its outcome counts
  from then, not from the command.
- For two days in August most answers did not reply to their command, the bot up throughout: a
  missing reply is no sign of an outage.

**How the parsers pair across one.** A reply names its command, so the turns' answers (§5) and the
others that reply are paired however late. The answers that do not reply (the accumulo's, §5.2, a
training's, §5.3, a gift's, §5.10, the market's, §5.11) are paired in order with the commands
waiting, and a command waits on **the bot's clock**, not the time's: how far the bot has answered in
that chat, the time of the latest message it is known to have answered. A reply sets it to the time
of the message it answers; an answer of its own, once paired, to its command's time; nothing else
moves it, not the time the bot speaks: live, it may answer a command 20 s or more after it, and the
time of such an answer would give up the command it answers, which would then go unpaired. Silent,
it stops. So a command is given up as unanswered only once the bot has answered a message sent more
than 10 s after it, however slow, live or in a replay; a watch keeps at most 1,000 waiting. An
answer more than a minute after its command is marked `replayed`, with its command's time (`asked`),
in the events that carry it.

**An answer heard before its command**: the account may hear the owner's own command, typed by hand
in the group, after the bot's answer to it, in the same second (4 of 10 such answers in one day's
live log, by 4 to 62 ms [M]; a command the shell's player sends is told to the parser before it goes
out). So in a group a bot message that found no command, an answer of its own or a reply to a
command not heard, is **held a moment**: up to 2 s by the messages' times, and 5 more messages of
its chat. A command heard then is paired with it as if it had come first: the one it replies to, or,
for an answer of its own, one whose message id is smaller than the answer's (Telegram's ids grow in
each chat; by time where an id is missing). Its event is the answer's, with its chat, id and time; a
refusal so paired ends its command's wait. Past its bound, a held answer stays no one's. In private
nothing is held: an answer with no command waiting is the owner's (§5.2). A market's update is never
held: it is news to everyone as it comes.

### 5.16 The bot's health

Whether the bot is answering now, from what the parser reads (`src/health.ts`), on the measures of
§5.15: live, it answers within 2 s (98%); an outage is silence, then a replay in order, maybe in
bursts. Some days it lags for minutes while live, and not replaying: so it is suspect only after 4
minutes, and a reply up to 4 minutes late is in time.

| State         | Entered when                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `up`          | a reply within 4 minutes of what it answers (from any state); at the start, until told otherwise                              |
| `suspect`     | up, and the bot has said nothing for 4 minutes since one of its commands was sent (any player's, in any chat read)            |
| `down`        | suspect, and a command sent since went unanswered for 2 minutes, or 8 minutes of silence; catching up, 8 minutes of silence   |
| `catching-up` | suspect or down, and the bot speaks again: replies to what was sent before its silence (its replay), or words it cannot place |

- **Its commands** are those it answered in 95% of the exports' cases or more (`/lore`, `/l`,
  `/avventura`, `/accumulo`, `/i`, `/vai`, `/me`, `/info`, …); not `/dai` nor `/usa`, which other
  bots take too. Any word of the bot's ends their wait: a single answer never given (1%) or a day of
  answers that reply to nothing (August) raises nothing.
- **No command is special.** A command sent while the bot is suspect, by a player or by the owner's
  account (a probe another node sends, told to the parser as a send), is read as any other: its
  answer at normal latency is `up`, none for 2 minutes is `down`. In private the bot's first word
  after the owner's send is its answer, as the shell pairs it. Nothing here sends: what to send, and
  when, is a node's of the owner's graph, woken by `loregame.health`.
- **Back** needs a fresh reply: a replay's replies all answer what was sent before the silence, so a
  burst that stops (§5.15) leaves it catching up, and silent again, down. The replay keeps the
  order, so a fresh reply means it is through.
- **Every command held while `down`**: the state's readiness holds them all, with no end,
  `the bot is down`, as it holds them for the owner's ban; a shell player then sends nothing that
  would only join the backlog. Lifted as the health moves on. Not while `suspect` (mostly a slow
  bot, and a command sent then confirms an outage sooner), nor `catching-up`: only a reply to a
  command sent since the bot spoke again ends it, so a hold would wait on the other players. `down`
  ends at any word of the bot, and is reached only with a command unanswered, so a replay is due; if
  it is lost, a node that probes may repeat while `down`.

## 6. The owner's state at @LoreGameBot

`loregame-state` (`modules/game-bots/`) keeps what the `loregame` parser reads of the owner's turns.
It is a floor, not the truth, while the turns are all it reads:

- **The inventory** gains what a turn drops (with its `2x`) and the items of the owner's level-ups'
  lists (§5.4), and a listing (§5.8) sets it: each item a page lists is held exactly as it says; a
  listing followed from its first page to its last (its pages turn one at a time, so reaching the
  last saw them all; a listing without buttons is one page) is the whole inventory, every item exact
  and those it does not list gone, as of then (`listed`). An item dropped into an inventory listed
  whole is exact too (none was held). A filtered listing, a page whose buttons are not known (an
  export), a chain whose first page was missed, or one with an item cut between two pages is a part:
  exact for what it lists, no more. An item held exactly that a whole listing says otherwise is a
  mismatch (`stats_drift`, `inventory`: each count expected and said). The shop (§5.12), the
  generators and `/usa` (§5.13) and the recipes (§5.14) change items too.
- **A turn cut off** (§5) may have gained an item the reply lost, so the inventory is marked
  uncertain, not changed.
- **The bans** (§5.1) of every player the parser heard of, the owner's and the group's: per player,
  when the ban ends (none if the bot does not say) and when it was told. A ban ends in the state
  when the parser says the bot served the player again, and one past its end is dropped at the next
  event, by that event's time. `state.ban({ player? })` is a player's (the owner's unless named),
  `state.bans()` every one; `loregame-state.banned` and `loregame-state.unbanned` announce each
  change, for any player, from live news alone. The owner's ban holds every command of the readiness
  (§5.1): a ban is the account's, whatever the command.
- **Generator flows** (§5.13): each player's `/genera…` flow while open, as `loregame.flow` tells
  it, in their record (`players.<key>.flow`: `flow`, its command's kind or none; `since`, when it
  opened; `chat`, where; none while closed), and the owner's as the state's own, `owner.flow`.
  **While the owner's is open, every command of the readiness is held** (`why`:
  `the owner is in a /genera… flow`), with no end, through the same hold as a ban: a shell `player`
  bound to the state sends nothing, which the bot would take as the flow's input, until the flow
  closes, then plays again. A stuck picker holds it as long as the bot keeps refusing (nearly 17
  hours, the longest the owner's exports show), until a command of the owner's is answered as a
  command. A flow replayed (`playback`) is applied as state, the hold included, never acted on. The
  migration to 0.66.0 adds them, none open: no event of the log before it is a flow's, so nothing is
  rebuilt. A command the owner sends by hand while their flow waits for input is never a turn sent:
  the parser publishes no `loregame.sent` for it (§5.13).
- **The accumulo** (§5.2): the turns taken since it was last emptied (`count`), counted here, and
  the bot's own word on it. `count` is an estimate, `exact` once the bot's counter or a use has set
  it, and not charged below the level the bot's gate names. **`ready` is the bot's word alone**: a
  turn's line (one copy), or a counter at its maximum, until a use or a counter below it; our count
  reaching the maximum is not a go, so the readiness unlocks `/accumulo` on it alone. Where the two
  disagree it keeps `drift` (the latest ten) and announces each as `loregame-state.accumuloDrift`,
  once until something else differs: `count` (the bot's counter is not ours), `early` (the line
  before our count reaches the maximum, as when the maximum is lower, or a story quotes it), `late`
  (our count reached it and there is no line), `lapsed` (it was full and the line is gone with no
  use seen), `not_ready` (a counter below the maximum while we held it full) and `used_early` (used
  with no line, short of the maximum). A floor says nothing against the bot, so `early`, `late` and
  `used_early` need an exact count. The bot's word wins: the state follows it, and does not learn
  the maximum from a line. `state.accumulo()` is the section; `loregame-state.accumuloReady` and
  `accumuloUsed` announce the rest.
- **The training** (§5.3): the readiness's, a day after the owner's last training.
- **A level-up** of the owner's (§5.4), whatever brought it, adds its items to the inventory, and
  opens the accumulo when it reaches its level.
- **The places** (§5.9, `places`): each place's level, the items entering it takes, the guardians it
  asks, and where one can go from it, the game's, from any player's answers, each as last told
  (`as_of`); an arrival tells what its place takes now. `requirements_as_of` is when its
  requirements were last told (a statement or an arrival; none if never, and a trip then knows
  nothing of the step): a statement older than it is not taken. The migration to 0.46.0 dated those
  held by the place's `as_of`, a place with none told none. **Seeded from the exports**
  (tools/media-seed): each place's requirements as a replay of the exports ends with them, taken at
  the next start where those held are older, or none. An arrival sets a player's `location`, and
  takes the items entering consumed from their inventory, one each; `/v` sets it too.
- **The guardians made** (§5.9, `guardians`, `state.guardians()`): by the code of a place a guardian
  is asked from, whether one has been made there, by anyone, as last told: a refusal's or a
  `/requisiti`'s (`Hai già:`, or `Ti serve:`), whoever's, an arrival's (all its place asks, made),
  and a guardian made by a generator, at the place its player stands (§5.13).
- **The market** (§5.11), the first part of the state that is a series through time, not only a
  value now:
  - **The companies there are** (`market.companies`, `state.market()`), the primary way to follow
    it: each by an **id** of its own (its first name's letters: `f-r-o-d-e-capital-partners`, with
    `-2` after when another had it), under which everything of it is kept whatever it is called: its
    name (its latest, emoji included), every name it had (`names`, each `since`), its latest value
    (`quote`: value, change, percentage, direction, how it was told, when) and its page (`page`:
    leader, members with their faction, level and power, power, value, profile).
  - **A rename** (`src/companies.ts`): a name the market writes that no company has now is the
    company's that had it, or whose letters it has (emoji and symbols aside), or, in a whole
    listing, whose value it carries on (its value less its change), each only when one alone fits. A
    company's page, which names it without its emoji, and an investment are the company's whose name
    or letters they have.
  - **Gone**: every listing (an update, or the market listed) quotes the whole market, so a company
    it does not quote is gone (deleted, closed, or missing for now by a slip of the bot's): kept
    apart with its history (`market_history.gone`, since when, its `points`), out of the series of
    those there are. Quoted again (by a name it had, or its letters, when one alone fits), it is
    back under its id, its history whole. **Two weeks after its newest value it is forgotten**,
    history and all, at the market's next listing; a company that takes its name then is another. A
    listing told late (older than the latest) renames and removes nothing.
  - **Each company's series** (`market_history.series`, by id, the companies there are only;
    `state.marketHistory({ company?, since?, until?, gone? })`, those gone too with `gone` or when
    one is named, by its id or any name it had, each with its name and when it was gone): a point
    `{ t, value, change, pct, via }` for each update (`update`, the bot's own; `forced`, out of
    turn), and for a market listed (`listing`) only when it shows a value the point before does not.
    The same update heard twice (told the same way, the same value and change, within 2 minutes) is
    one point, a point told late takes its place by time, and a company keeps its latest 3,000 (two
    years at four a day). Apart from the market's section, so that the companies there are read at a
    glance.
  - **The bot's updates** (`market.schedule`): their interval, learned from their times, not from a
    clock (the interval most seen among the latest twelve, to 5 minutes, once seen three times: 6
    hours). An update a whole number of intervals after the last (10 minutes either way) is on
    schedule, and the ones between it and the last are **missed** (`missed`, ISO); one off it is out
    of turn, `forced`, as its developer's are. The schedule moves with the bot's clock (summer time
    ended on 25 October 2026, and every update came an hour later in UTC): an update off it that the
    next one follows by an interval starts it anew, and is relabelled `update`. `state.market()`
    gives the `next` update due.
  - **`loregame-state.marketUpdated`** announces each update, live: its `via`, its `quotes` (each
    with the company's `id`) and the companies it made `gone`.
- **Every player's investments** (`investments`, `state.investments({ player? })`): each open one,
  by the company's id (with its name), as an investment (its `invested` and `entry` value), a market
  listed to them (all of them: the others are gone) and a withdrawal (what is left, or none) tell,
  and `now`, its worth at the company's latest value. An investment sets their `coins` exactly
  (`Ti rimangono`); a withdrawal adds what it cashed.
- **Neutrality** (§5.9): a ticket used is gone from its player's inventory, and adds 10 hours to
  their `Neutralizzato` (in their `effects`, exact); its end, told the owner, takes it off, and
  moves them out of a neutral place to the same step of their faction's ladder, not exactly (their
  next turn tells). Another player's end is not told: their effect's time ends it, and their next
  turn their place.
- **A trip, planned** (`state.trip({ to, player?, at? })`, `src/trips.ts`): the way from where a
  player is (the owner unless named) to a place, through the exits told and each ladder's next
  steps, and each step's level, the items it takes (those an earlier step took are not there for the
  next), those the player is known to lack (`missing`) or not known to hold (`unsure`), the
  guardians it asks and whether one has been made at each (`guardians_ok`; a neutral place asks none
  of a faction's player), and for a neutral place entered from a faction's by a faction's player
  (not one of `Il Neutrale`), whether `Neutralizzato` holds; `ok` is true, false (something known
  lacking), or none (a step it cannot tell: a place whose requirements were never told, a guardian
  not known, an inventory not listed).
- **How far a player can move** (`state.reach({ player? })`, `src/reach.ts`): the walk below over
  the state's places, guardians made and recipes, for a player (the owner unless named): their
  faction's ladder (`Bene` `B`, `Male` `M`, `Neutrale` `N`, from their `alignment`), their
  `location`, their profile's `level` and their inventory (whole once listed). The answer: `player`,
  `ladder`, `from`, `level`, the walk up's fields (its `unknown` also `player` or `alignment`, not
  known) and `down`, the walk down and back (none without the player, their alignment or a place of
  a ladder).
- **The walk** (`src/walk.ts`, pure, exported for consumers: `walkUp(world, walker)`,
  `walkDown(world, walker)`): the game's rules of moving (§5.9), over plain data in the shapes the
  state's queries answer. `world` is `places` (`state.places()`), `guardians` (`state.guardians()`)
  and `recipes`, tried in order, each `{ name, made, ingredients }` (`made` the item it gives, each
  ingredient `{ item }`, one of each taken): `recipesForWalk(state.recipes())` gives the state's own
  whose item given and ingredients are known, and a consumer that knows more recipes than the state
  (from other sources) passes its own. `walker` is `{ ladder, at, level, items, whole }`: their
  ladder (`ladderOfAlignment` reads a profile's alignment), their place's code, their level (none if
  not known), their inventory's items (each `qty` and `exact`: a count not exact is a floor only)
  and whether it was listed whole (an item it does not name, they hold none of).
  - **Each place entered takes its items,** one each, from one copy of the inventory, again when
    entered again, so a player below the highest place they reached (gone down to play a lower
    place's turns) who spent them is stuck lower. Each step needs its level (§5.9: as told, else its
    step's; **not checked where the player's is unknown**: few profiles are read, and where they
    stand bounds it), each guardian it asks made (by anyone; a neutral place asks none of a
    faction's player), and its items.
  - **An item not held is crafted** from a recipe that gives it: one of each of its ingredients,
    drawn from the same copy, each held or crafted in turn through chains of recipes (one whose item
    is already being crafted down the chain is not tried), so an ingredient spent on one need is not
    there for another; a craft gives one of its item (§5.14). Held items go first, then the recipes
    in order, the first that can be made.
  - **Up** (`walkUp`): from where they are, a faction's player on the neutral ladder walking back
    first, the shortest way through the exits told and the ladders' steps (`N1` to `B1`, `N2` to
    `B2`, `N3` through `N2`; neutrality is not checked, as its end throws them out to their own
    ladder anyway), then up a step at a time: `path` (the places entered), `steps` (what each of
    them took, in the same order: its `code`, `name`, `level`, `level_told`, `level_ok`, the
    `guardians` it asked, all made, and its `needs`, each item classified as `next`'s are, as drawn
    from the copy there), `reached` (K: `{ code, step }`, the highest step of their ladder they can
    be at now; none if they cannot get back to it), `next` (where it stopped), `top` (no place known
    above K), `unknown` (why it could not be told: `location`, not a ladder's place; `way back`,
    none known; `requirements`, a step never told; `guardian`, one not known made), `unsure` (the
    items taken that it is not sure they have: held per a floor, or crafted from one) and `crafted`
    (the recipes made, in order).
  - **Down and back** (`walkDown`): on their own ladder alone, the deepest step D below theirs, S,
    that they can walk down to (S−1, …, D) and back up from (D+1, …, S, S entered again), each depth
    walked from the whole copy, from S−1 down until one fails: `deepest` (D; none if not even S−1
    and back), `path` (D's walk), `next` (the depth that fails, `depth`, and where its walk
    stopped), `bottom` (no place known below D), `unknown` (as up's, or `off ladder`), `unsure` and
    `crafted`.
  - **A step stopped at** (`next`): `code`, `name`, `level` (`level_told` false when its step's),
    `level_ok`, `needs` (each item it takes, as the place lists it, with `held`: `held-exact`,
    `held-floor`, `craftable` from what they hold, or `missing`; `sure`, that it rests on exact
    counts alone: never a floor's, a craft's when every ingredient's count is exact, a missing
    item's when its count is exact or a whole listing names none of it, and so for each ingredient
    of the recipes that give it; `crafts`, the recipes made for it; `craft`, a craftable one's tree
    as the walk made it: its `recipe` and its `uses`, each ingredient drawn from the copy, with its
    `held` (held exactly, per a floor, or crafted, with its own `craft`) and `sure`), `lacking` (the
    missing ones), `unsure` (those of them not sure), `guardians` (those known not made) and `sure`
    (they surely cannot enter it: their level too low, a guardian not made, or an item surely
    missing). **What a craftable item tells a recipe gives is the game's secret,** as `made` is: for
    choosing alone, never shown to players.
- **The shop** (§5.12, `shop`): its `day` (the date in Italy, when it changes), its `sagra` and its
  `items` (each `item`, `rarity`, `tags`, `price`), as the day's latest listing told, whoever's (one
  for every player); the items each player has bought that day, apart (`bought`, by player, as their
  own listing's `✅` marks them, forgotten at the next day's listing); and every item seen on sale
  (`seen`, by name: rarity, tags, `first` and `last` day, `days`). A listing of a day before the one
  kept changes nothing. `state.shop({ player?, at? })` answers the day's items, each `bought` by the
  player (the owner unless named; none when their listing of the day was not read), and whether its
  day is `today`'s; `state.shopSeen()` every item seen. **`loregame-state.shopChanged`** announces a
  new day's items, or the day's told otherwise (`day`, `sagra`, `items`), with those never seen on
  sale before (`new`), from live news alone. **A purchase** (§5.12) puts its item in the buyer's
  inventory, as a drop does (`via: purchase`), and takes its price off their `coins` (exact if they
  were); the listing edited back marks it bought for the day.
- **A generator used** (§5.13) is one of its kind gone from its player's inventory (exact if it
  was); what it made or gave is in it, as a drop is (`via: generated`: an item made, equipment
  assembled, a blueprint's copy); its reward and cost move their `coins`; a guardian is recorded as
  made where its player stands (`guardians`, §5.9); a season made takes every season generator of
  its faction's players. A recipe made by `/generaricetta` costs its author its generator and coins,
  and neither takes its ingredients nor gives its product (§5.14). Equipment keeps the level range
  its outcome tells. **An item made usable** is tagged `usabile` from its outcome on, in the
  catalogue and in every inventory that holds it. **A refusal** (`loregame.flowRefused`) is evidence
  only where it can mean one thing: `Non possiedi l'oggetto!` to a `/genera…` itself, no generator
  of its kind held; the coins asked after a confirmation, the very cost it said, fewer coins than
  that (one less than asked at most, not exact). **The moving box opened** is gone, and what it held
  is in the inventory (`via: used`).
- **The recipes** (§5.14): the game's (`recipes`, `state.recipes()`), by name, each one's `level`,
  its `ingredients` (each `item`, its `rarity` and `tags`, one of each taken: from its creation,
  then from a recipe made, or from an answer, the items lacking and those held alike) and what it
  gives (`made`, once seen made), as its creation, then any player's list, answers and crafts last
  told. An answer and a craft always win over the creation, since the game renames items, and a
  list, which tells no ingredient, never undoes them; and each player's (`recipes` in their record),
  as their list and answers last told: `level`, `lacking` (how many items) and `items` (which, from
  an answer, while as many lack), `starred` (made already: `[*]` in their list, or a make of theirs
  seen since; a later list is the authority). A list is the player's whole: the recipes it does not
  name are gone. **An answer is evidence of the inventory:** each item held, exactly so many; each
  lacking, none. **A recipe made** takes its items out (exact while they were), puts what it gives
  in, as a drop (`via: recipe`), and adds one to the player's `recipes` (exact if it was); which
  recipe it was is told by the items it took, or what it gave (as a craft showed it, else as its
  creation told), when one recipe alone fits, else by the story its creation recites (§6.6), and
  marks it made for the player (`starred`). **What a recipe gives is the game's secret** until made:
  `made` is kept for choosing (which recipes lead to a place's requirement); a consumer must never
  show it to players, nor to anything that writes to them. **`gives`**, in the queries' answers, is
  what its creation said it makes (`item`, as it was called then, and `rarity`; none if not known),
  before any craft, and the same secret: the product is put in no catalogue, inventory or discovery
  until a craft shows it. **A recipe's description is one text,** which the state records in two
  places: its creation's `text` (§6.4, the `/generaricetta` preview) and its discovery's `story`
  (§6.6, the `e …` its first craft recited). Both are kept, and the queries answer it once, as the
  recipe's `description`: the creation's text, else the discovery's story; none if neither (or
  blank). `described` tells where it is recorded and whether the copies agree: `creation` or
  `discovery` alone, `both` word for word (trimmed, as a craft is matched to its creation), or
  `mismatch` (both, told otherwise, say a typo fixed in one: the creation's is the description);
  none without one. **`state.recipes()` answers every recipe the state knows:** the game's, then,
  the earliest first, those known by their creation alone (their ingredients not known: `made` none,
  no `ingredients`, `level` the creation's, `as_of` its time); a craft's recipe is one of them.
  Worked out once per state. `state.recipe({ name, player? })` answers one of them, by its name or a
  part of it as `/ricetta` does, with a player's own (the owner's unless named).
- **The catalogue** (`catalogue`, `state.catalogue()`): every item seen in the game, by name, its
  `rarity` and `tags` as last told (an item told without its rarity, a gift's at times, keeps the
  one known; one the ingredient picker's button names, its tags not told, keeps its tags and any
  rarity known, and has none, empty, until a sighting or a filter tells it), when it was `first`
  seen and how (`via`: `drop`, anyone's turn; `level-up`; `inventory`, anyone's listing; `gift`;
  `place`, a place's requirements or what an arrival consumed; `shop`; `generated`, an item a
  generator made or gave; `recipe`, one a recipe takes or gives, or the ingredient picker names,
  §5.14; `forwarded`, below), and when the game itself first saw it (`seen`), by any of those
  sightings but a forwarded creation: an entry's `first` unless forwarded, `null` for a forwarded
  one the game has not seen since. **A forwarded creation:** a player can make an item with a
  `/genera…` command in their private chat with @LoreGameBot, which the state never sees, then
  forward the bot's creation message to another bot (a consumer's attribution flow).
  `actions.catalogueForwarded({ item, rarity, at })` adds it: its exact name, its rarity as the
  message tells it, and the message's original time (ISO). A new entry is `via: forwarded`, `first`
  that time, its rarity, no tags, `seen: null`: the item may never have been in a chat the state
  reads, so a consumer offering it to anyone but its author waits for `seen`. Its first sighting
  after sets `seen` to that sighting's time, and no later one moves it; sightings update its rarity
  and tags as any entry's, and `first` and `via` stay. It is a dated fact of the node's own event
  log (`loregame-state.forwarded`), read back with the parser's events by the catch-up, so a rebuild
  from the log and the exports (§6.5) keeps it. An item the catalogue lists already is not added
  (`{ ok: true, added: false }`): when it was made, if the state knows of no creation of it then, is
  kept all the same, a fact of the log too, for its name's history (§6.10), and nothing else changes
  nor is logged, so a caller may replay all it knows; an invalid input is refused
  (`{ ok: false, error }`), nothing written. It is **no discovery** (§6.6).
  **`loregame-state.itemsCatalogued`** announces the items new to the catalogue (`items`, each
  `item`, `rarity`, `tags`, `via`, `seen`), a forwarded one included, from live news alone; a
  forwarded entry seen later is no new item, and is not announced. Replayed (`npm run lore-check`),
  the owner's exports catalogue 719 items over their whole span, the game before its reset of 17
  August 2026 included (§5.9: its items were discarded), and **361 since the reset**
  (`--since 2026-08-17`): 212 first seen made by a generator (most items are players' own, dropped
  afterwards), 113 in a drop, 16 in an inventory, 8 in a gift, 4 at a place, 4 in the shop, 3 in a
  recipe, 1 in a level-up; 8 of them generators. A state that started after the reset holds no item
  of before it.
- **The pictures** (§6.2): each place's and each guardian's, kept once, at its first sight.
- **The guardians** (§6.7): each one seen made or fought this season, or whose creation was
  forwarded to another bot, with its level, its pictures, and its author (its creation's).
- **Who created what** (§6.4): each thing a generator made this season, by its outcome's message,
  with its author, amendable.
- **Rebuilt from the exports** (§6.5): a history of every parser event the exports hold, taken at
  the next start with the log, the amendments and pictures kept.
- **Item names** (§6.10): the names that look alike and may be one item's, renamed by hand, as the
  owner answers them; every query answers an item under the name it has now.
- **What the ingredient menu misses** (§6.11): the items a complete look at it did not list, each
  removed, renamed or there all the same, as the owner answers; one removed says so in the
  catalogue.
- **Who discovered what** (§6.6): each item's and recipe's first turning up in the game this season,
  with who found it, and each item's first ownership in a group chat.
- **Their profile** (§5.5), and who they are (`owner.player`: the account's id once told, else their
  username, §6.3), as with every player's (§6.1).
- **Items and players are named by players**, anything, `__proto__` included.

### 6.1 Every player

The state also keeps **every player** whose turns the account reads (`players`, by their stable id;
by their username alone until the people directory gives its id, §6.3; the owner's included), from
five events of the parser for any player, `loregame.playerTurn` (a turn, or a "too soon"; with the
turn command's message id, `message`, and the bot's answer's, `answer`, so that a consumer can reply
to a player's turn: a supergroup's message ids are the same for every member, a bot's too),
`loregame.playerAccumulo` (an answer to `/accumulo`), `loregame.training` (an answer to
`/allenati`), `loregame.levelUp` and `loregame.profile`: the bot replies to a turn command naming
nobody, so the parser names the player by the message it replies to, and pairs an `/accumulo` or a
training answer as it does the owner's (§5.2, §5.3, §5.4). Per player:

- **in the game:** their name and level, as a fight's line and a level-up (§5.4) say;
- **turns seen**, the last one's time, and their **rest** (15 minutes, 30 after a fight lost, a "too
  soon"'s wait, §2);
- **unseen turns:** players also play where the account does not read, in their private chat with
  the bot. A "too soon" to a player we held rested tells of one, which is counted, charges their
  accumulo, and leaves its count a floor;
- **their accumulo**, with the owner's rules (§6): the turns counted, the bot's word (`ready`), and
  the drift between the two, which a turn unseen does not count as a disagreement. Two more things a
  turn tells: **below level 4** (known from a fight's line or a level-up) nothing charges it, and
  **a turn well before the rest was over** while the accumulo was full tells of a use the account
  did not hear (in private: `unseen_uses`), which empties it, unless it came within a minute of the
  last turn, which the bot answers as a turn at times (§2: `double_turns`);
- **their trainings** (§5.3): those seen, the last one, and until when the next waits (a day after
  it, or a "too soon"'s wait); a "too soon" whose wait ends well after the one predicted tells of a
  training in private (`unseen`);
- **their XP** (§5.4): what the account saw them gain (`seen`), how much since their last level-up
  seen (`since_level`), and their latest ten level-ups with the XP seen before each;
- **their profile** (§5.5), the last one the account read, as the bot gave it, each line a stat of
  its own (`profile`: `level`, `xp`, `coins`, `skills`, `equipment`, …), the effects with when they
  end; it sets their level. `state.profile({ player?, stat? })` answers it whole, or one stat by its
  dotted path (`skills.Stoccaggio`, `equipment.weapon.level`), the owner's unless named;
- **their profile picture** (`picture`, `src/profile-picture.ts`), as last seen in any profile of
  theirs the account reads (`/me`, `/info`, `/info <username>`, in any chat; a profile is a photo of
  it, §5.5). Each profile tells it as of its time: one that carries media has its picture fetched
  through `photo`, live, as the places' are (§6.2), every time, since a player may change it
  whenever they like; one without records **none, as of its time**, so a picture since removed is
  known. The record: the latest profile seen (`seen`), whether it carried a picture (`shown`) and
  its message (`message`); the picture as last seen (`current`, an entry of §6.2, or none) and when
  (`as_of`: the latest profile it was fetched from, or seen without one); and every picture kept
  (`media`, newest last, the same picture seen again one entry). A fetch that fails, or none without
  the `photo` edge, leaves `current` as it was, older than `seen`; a failed one is tried again,
  bounded, while that profile is their latest (§6.2), and is not asked for again at a start: their
  next profile fetches it. **Read:** `state.profilePicture({ player? })`, the owner's unless named
  (a username in any case, or an id): `{ player, picture, as_of, seen, shown, media }`, `picture`
  the entry whose bytes `state.media({ id })` gives (none: their latest profile showed none, or none
  was fetched yet); none before a profile of theirs was seen with its media told. Nothing here sends
  a command: a module that wants it fresh sends `/info <username>` itself, through its own chat-out
  edge (the owner's account, in its private chat with the bot), and the state sees the answer like
  any other. The migration to 0.69.0 adds it, none, to every player kept;
- **their stats now** (`stats`): the last profile's, each moved by the commands the parser reads
  since, with whether it is still `exact` and when it changed (`as_of`). A turn moves `xp` (§5.4),
  `episode` (one more) and `location` (its place: the profile's location was the last turn's place
  in all 31 of the owner's [M]), and the `level` the XP makes; a training moves `xp`; a level-up
  sets `level`, adds its coins to `coins`, and raises `xp` to its threshold if short (not exact); a
  purchase (§5.12) takes its price off `coins`, a generator (§5.13) moves them by its reward and
  cost, and a recipe made (§5.14) adds one to `recipes`. A stat stops being exact when a change to
  it is not known whole: a turn told of by a "too soon" alone (`xp`, `episode`, `location`,
  `level`), a draw, a turn cut off. A stat no command read moves (the equipment, the skills, the
  company, …) stays as the profile said, exact. **Before a profile** there are none but where they
  are and their faction: a turn, an arrival or `/v` sets `location`, exact, with or without a
  profile; and, while no profile told it, `alignment` from the place's ladder (`B<n>`, `Il Bene`;
  `M<n>`, `Il Male`: a faction's player is not seen on the other's [M]; a neutral place tells
  nothing), not exact, until a profile says it. `state.stat({ player?, stat })` answers one, by its
  dotted path, with its `exact` and `as_of`;
- **their skills and gear** (§5.6, §5.7): the skills menu is a part of a profile, checked and
  seeding `skills` and `skill_points` (the points left, which the profile does not show and keeps);
  a level-up adds its points; a purchase the account did not hear (the menu's buttons) is no
  mismatch. An answer to `/equipaggia` moves `equipment`: the item equipped in the slot of the one
  it replaced, else the slot their `gear` knows (every item seen worn, by name: its slot and its
  level range) or the owner's drop's tag says; an item taken off empties its slot. A slot or a range
  the state cannot tell leaves it not exact. The slots listed are a part of a profile, checked and
  seeding `equipment`;
- **their stats' mismatches** (`stats_drift`, the latest ten): each stat held exactly that the next
  profile, menu or listing says otherwise (`stat`, `expected`, `said`, when), announced live as
  `loregame-state.statsDrift`; then it seeds the stats it says again. An effect is compared by
  whether it still holds, not by its end (told to the second). A mismatch tells of a command the
  parser does not read (the company, a recipe, a button pressed, …), or of a rule the state has
  wrong. It is the state's own record, not the shell's drift (bot-os.md P5), which counts a parser's
  unread messages and would pause the players over it.

Measured [M] with `npm run lore-check` (tools/lore-check/README.md) on the exports of Oct–Nov 2026,
every player of the group: the counter the bot gives agrees with the state's in 98% of its readings,
and a "too soon" with the rest predicted in 99%; a training's "too soon" with the day predicted in
98% (the rest are trainings in private); a profile's level with its XP in all 103 of them, and its
XP with the state's in 33 of the 34 intervals whose turns were all seen (the one apart by a
training's +15, in private). Every turn seen before the rest was over is explained: after a use of
the accumulo the account heard (293), a second turn within a minute (§2: 3), or a use in private
(1). Of the owner's stats, the mismatches the profiles told are the coins (22, the shop's and the
market's), the company joined, a recipe, the Neutralizzato effect, an armour worn without a message
the account read, and one turn not seen (its XP and its episode); the skills bought are each a
purchase the next menu explains.

What it keeps of a player is a floor of what they did, and better as they play in the group. A
player is known by their id and username (§6.3); one without a username is not kept, and a bot
account is none (§6.3). **Their inventory** is kept as the owner's is (their drops, their level-ups,
their listings: `inventory`, the owner's being the state's own), so that `state.holders({ item })`
tells who holds an item, and how many.

**Each player's high-water mark**: the highest **ladder step** they have been seen at this season,
never lower. A step is the number of a ladder's place code (`B3`, `M3`, `N3`: 3), compared across
the three ladders; an `X` is none. A player is seen at a step by what puts them there: a turn's
header (`Lore - <place> [<code>]`, any player's), an arrival
(`WOOSH! Sei arrivato alla Stagione …`), `/v`'s answer (`Ti trovi nella stagione …`) and a profile's
`Attualmente in …`; not a refusal, `/requisiti`, a place listed among the exits, nor a level gate. A
faction's player at `N1` with a ticket is at step 1.

- **`players.<key>.high_water`**: `{ step, code, as_of }` (the code with its ladder's letter, and
  when they were last seen there), none until a step is seen; `players.<key>.steps_seen`, each code
  with when it was last seen, what the mark is drawn from. `state.player({ name })` gives both, by
  username or id; a rise is a change of `players` (`loregame-state.changed`).
- **The season** starts at **the latest reset of the game** (§5.9: 17 August 2026, 19:21:17 UTC).
  The state shows it as `season.since`; a sighting before it is never kept; with none, every one is.
  - **A reset seen** (`loregame.reset`, live or replayed) sets `season.since` to its time, unless
    the state holds a later start (an older reset never moves it back), and sets **`season.stale`**:
    the state still holds the season before it. **A reset clears nothing**: the marks, the
    inventories, the creations and the discoveries stay as they were, until a rebuild from exports
    that include the reset (§6.5) makes the season's state, which clears `stale`.
  - **Seen live** (not played back), the node tells the owner (`ctx.notify`, which `owner-notice`
    delivers): _A reset of the game was seen at <time>: the state still holds the season before it.
    To recover, backfill from exports that include the reset (tools/lore-history), then clear this
    node's stop._ And it **stops** (the shell's safety stop, kept across restarts until the owner
    clears it in the editor). At a start with no history to take and the state `stale`, it tells and
    stops again, so it never runs on two seasons mixed. A replayed reset never stops or tells. The
    game's reset is not acted on otherwise: the parser's own state, and whatever depends on it, are
    the owner's to reset.
  - **Only a reset sets the start**: one seen live or replayed, or a history's `since` taken in a
    rebuild (§6.5), which applies it first. The node has no `season_start` config: a saved config
    holding one loads, the key ignored (the node's schema drops a key it does not know), and the key
    can be deleted.
- The migration to 0.57.0 starts every mark empty: they fill in from the next sightings.
- **The marks through time**: each step's sightings are kept by when **first** and **last** seen
  (`steps_seen.<code>: { first, last }`), so that the mark a player held at any time this season is
  known: the highest step first seen by then. **`state.mark({ name?, at? })`** answers it (`name` a
  username or an id, the owner's without one; `at` an ISO time or ms, now without one):
  `{ step, code, since }`, `since` when they first reached it, or none before any. A reset makes
  every place new, so a step seen before the season's start says nothing of when the player reached
  it again: such a sighting is never merged into the step's this season. A span across the start (a
  seed's, or one an older state kept) is kept from its last sighting alone, the one sure to be this
  season's; the migration to 0.62.2 does so, and a rebuild from a history (§6.5) gives each step's
  exact first sighting again. The migration to 0.58.0 takes a step kept by 0.57.0 as first seen when
  last.
- **Seeded from the exports** (tools/sightings-seed): the players' steps seen in them, by Telegram
  id, merged at the next start into those kept (the earliest first, the latest last: a second seed,
  or what the live log holds already, adds nothing). An export gives ids and display names, never
  usernames: a player the state keeps by username alone is kept apart under their id until an event
  links the two (§6.3), then merged. The seed writes no picture and no file.

### 6.2 The pictures

The game shows a picture with much of what the state keeps: a place's creation card, an arrival and
a `/v` are a photo of the place (§5.9); a turn's answer is its story's, or the enemy met's, a
guardian (§5); a story's creation card its story's, a guardian's confirmation its guardian's
(§5.13); a profile its player's profile picture (§5.5); a `/usa` of an item made usable, or its
creation's content, the item's (§5.13). The state keeps **each place's pictures** (`media` in
`places`, newest last), **each guardian's** (`media` in `bestiary`, §6.7), **each player's profile
pictures** (`picture.media` in `players`, §6.1), **each story's** (`media` in its creation, §6.4:
its outcome's photo, when its player gave one, fetched at its creation and asked for again at each
start until fetched), and **each item made usable's** (`item_pictures`, §6.8), so that a plugin
wanting one asks the state, not Telegram:

- **Fetched once, at first sight, live:** when the state applies an event that shows a place still
  wanting a picture (none kept, nor a message found to hold another kind of media) — its creation
  card (`loregame.generated` of a season), else an arrival or a `/v` (`loregame.travel`), each with
  its `answer`'s message id — it fetches that message's photo through the account's `photo`
  (MegaBotTron1999's D151) on its optional input `photo`, one at a time. Live alone: a message may
  be deleted or edited later, so its first sight may be the only one; the catch-up from the event
  log at a start fetches nothing. A place pictured is not fetched again, so a picture changed later
  is seen only in a seed. A guardian's the same way (§6.7): its confirmation (`loregame.generated`'s
  `confirmation`), else a turn that fought it (`loregame.playerTurn`'s `answer`); a guardian still
  without a picture is the one fetch a start makes (§6.7). A player's profile picture is the
  exception: fetched at each profile of theirs heard live that carries media (`loregame.profile`'s
  `message`), since it may change at any time (§6.1); and so is an item's, at each use and its
  creation (§6.8).
- **A failed fetch is tried again,** bounded: one that threw or answered why not (not connected, not
  downloaded, refused) is retried after 1 minute, 10 minutes, 1 hour, 6 hours, then 24 hours
  (`PICTURE_RETRIES`), five retries, then waits for its next sight, a warning logged at each failure
  and one at the last (`given up until its next sight`). A message without a photo is final, never
  retried. What an item made usable holds is retried on, every 24 hours (§6.9). Each wait is a timer
  outside the queue, which queues the fetch like any other when due, so a retry never holds the
  others up; a retry no longer wanted is dropped: the place or guardian pictured since, or the
  player's newer profile seen. A new sight fetches at once, the retry due of an earlier one dropped
  and the count started anew. The retries due are in memory alone, so **each start asks once** for
  the picture of every guardian with none whose message is known (its confirmation, else its latest
  fight, as the state holds them; no read of the log), and logs how many
  (`the guardians' pictures still wanted: <n> asked for at the start`): a start is the backfill
  after an outage. A start also asks for each story's picture and each item's use not fetched
  (§6.8), and for what each item made usable holds (§6.9). A player's is not asked for at a start
  (§6.1), nor is a place's.
- **An entry** is `{ id, kind, mime?, width?, height?, source: { chat, message, via, at } }`: `id`
  `sha256:<hex>` of the bytes; `kind` `image` (kept), `other` (the message holds no photo: another
  kind of media, its source alone), or `unknown` (not fetched: no `photo` edge, or the fetch failed;
  tried again as above, one entry however many tries); `via` `creation`, `arrival`, `v`, `export` (a
  seed), `turn` (a guardian's, fought), `confirmation` (a guardian's, made), `profile` (a player's),
  `use` (an item's `/usa` answer), `utility` (an item's creation's content) or `forwarded` (a
  guardian's creation message forwarded to another bot, its photo given by
  `actions.bestiaryForwarded`, its `chat` and `message` empty, §6.7). Without the edge, a place's or
  a guardian's first sight's source is kept, no bytes (a player's profile seen is in their record,
  §6.1). A picture that changes is a new entry, the earlier kept; the same picture seen again is
  one.
- **The bytes** are the state node's files (D149), `sha256-<hex>`, one per picture whatever the
  places showing it; never in `state.json`. `state.media({ id })` answers them as the core's
  `MediaResult` (D153), `{ ok: true, media: { data, mime, width?, height? } | null }` or
  `{ ok: false, error }`, as `photo` does; `state.places()` carries the entries.
- **A story's picture is its creation's alone,** none is kept from a turn: no guardian's picture was
  taken for a story's [M: the live state on 7 Dec 2026 kept 19 entries, all of places: 16 seeded
  from the exports, 2 arrivals, 1 `/v`, none of a turn]: nothing to move.
- **Seeded from the exports** (tools/media-seed): an export made with its photos holds them, by
  message. Over the owner's exports (one holds photos, 22–26 Oct 2026: 881), `npm run lore-check`
  counts, since the reset, 8 creation cards of seasons read (1 with its photo), 60 of stories (1),
  17 guardians made (none), 69 arrivals (1), 155 `/v` (3), 15,127 turns (737): 3 places pictured,
  each by one picture.

### 6.3 People by their stable id

A Telegram user may change their username at any time, or drop it, and another may take it; their
numeric id is what lasts (MegaBotTron1999's D167). A player is kept by their id alone, and their
username is looked up when shown, never stored beside the id:

- **A player reference** (`src/player-ref.ts`): `{ id }` (their stable id) or `{ username }` (their
  username, while no id can be resolved), **never both, never neither**: the schema
  (`playerRefSchema`) and the type (`PlayerRef`) refuse a record carrying both fields, or none.
- **Every event names a person by reference** (`loregame.*`, and the state's `banned`, `unbanned`,
  `statsDrift`, `created`, `creationAmended` and `discovery`): `player`, by their id when the
  account knows it (the owner's is the account's own; another's from the account's people directory,
  which knows everyone whose message it read), else by their username alone, as the bot's text names
  them (a gift's receiver, a profile's `👤`, a company's page, a player no connector has seen); a
  gift's receiver `to`, a company's `leader` and its members' `player` likewise. `player` (or `to`)
  is none only for the owner while the account knows neither their id nor their username.
- **Two events pair an id with a username**, as what they tell, not as a reference:
  **`loregame.renamed`** (`playerId`, `playerName`, `previousName`), a person the account knows,
  seen under a new username (the directory's `onRename`); and **`loregame.identified`** (`id`,
  `username`), the state's own, never published: a username the people directory now knows the id
  of, handed to the reducer by the node before the first event naming that id in a run (live, or
  read back from the log at a start or a rebuild).
- **The state keeps each player, ban, day's purchases, creation author, discoverer and company
  page's people by reference**, a player under their key (`players.<id>`, else
  `players.<username>`), the owner as `owner.player`. A username kept alone is **swapped for the
  id** once known: by `loregame.identified`, by a rename of a username kept, and for the owner by
  the first event of theirs that names their id; if both were kept, the id's wins (a player's steps
  seen are merged).
- **A bot account is no player.** A bot never plays: Telegram delivers no bot's message to another,
  so @LoreGameBot never answers one, and a bot enters the state only as the game's text names it (a
  gift's receiver, a profile, an inventory's or a shop's header, a recipe's `@name`, a company's
  members). The state knows one from the people directory (`ctx.people.person(…).bot`): the node
  looks up the person an event names (its `player`, a gift's `to`) before applying it live, and at
  each start every person the state keeps as a player. Each bot it finds that the state does not
  know by that name is written to the node's own log as a dated fact (`loregame-state.bot`,
  `{ id, usernames }`), so that a rebuild keeps it, and handed to the reducer as `loregame.bot`,
  never published; the state keeps them in `bots`, by id, with the usernames it may know each by and
  since when. A bot the directory has not seen yet is a player until it has: then the next event
  naming it, or the next start, sweeps it out. Of a bot the state keeps **no player record** (no
  level, location, mark, stats, inventory, investments or flow; no profile picture, nor is one
  fetched), **no ban and no shop purchases**: a gift to a bot moves the giver's side alone. What its
  profile, inventory, shop or recipes show stays for the catalogue, the places, the recipes and the
  bestiary, **credited to no one**: a discovery's `by`, a creation's author (its item and guardian
  kept) and an item's picture's `player` are none. A company's page keeps a bot as the game shows
  it. **No sender is filtered**: @LoreGameBot's own messages are a bot's (`senderBot`), and the
  forwarded confirmations (`catalogueForwarded`, `bestiaryForwarded`) come from it, and are taken.
  The migration to 0.82.0 adds `bots`, none known, and the next start's sweep finds those the state
  kept.
- **Queries take a username (any case) or an id**, and answer by reference: showing a username is
  the caller's, through the shell's people directory (`ctx.people.person(id)`). The node resolves a
  username a query names to the id the account's people directory gives it, at query time, unless
  the state still keeps that player by the username (the owner's, or a player's key):
  `state.player({ name })`, `mark({ name })`, `ban`, `stat`, `profile`, `inventory`, `investments`,
  `shop`, `recipe`, `trip`, `reach`, `creations` and `discoveries` (`player`). A username the
  directory does not know (the account has not seen them since the instance started) finds a player
  kept by id only by their id. `state.holders` answers each holder's `player` alone, and
  `state.players()` each player known, the owner first.
- **The migration to 0.67.0** translates the state kept (and the state kept before a rebuild, and a
  creations seed waiting in the store): each person by their id where the state knew it (an id it
  kept them by, or the username a player kept by id had last), else by their username alone; each
  player's `name` and the owner's `name` and `id` dropped; a ban and the day's purchases kept by a
  username the state knew the id of, by that id.
- **The parser's own stores**: the bans it keeps across restarts (`bans`) and the players' flows
  (`flows`, each flow's `player`) key each person by their id whenever it is known (the message's
  sender's, the account's own for the owner, or the people directory's for a username the bot's text
  gives), else by their username alone, swapped for the id once known: when that person's message is
  heard, at the parser's start and at its first message for every username the directory knows by
  then; the id's entry wins if both were kept. So are the inventory listings it remembers, to name a
  later page's player. A store kept by an earlier version (by username) is re-keyed so, at the
  start: it keeps its shape, and the directory a re-key needs is the account's, which a store's
  migration cannot read.
- **Exports** give each sender's id and display name, never a username, so nothing is seeded by id
  from them.

**An event naming a person otherwise** (by `playerName`, `playerId`, `toName`, `toId`, `leaderName`
or `leaderId`) **is refused** (`loregame-state.refused`): the state and the event log read
references alone, and a log or a history (§6.5) that holds such events is translated to them before
the node reads it (a rebuild reads the whole log). The state's own migration translates what it
keeps (above).

### 6.4 Who created what

The state keeps **each thing a generator made this season** (`creations`, `src/creations.ts`), with
its author, from `loregame.generated` (§5.13): the game's content, each piece credited to the player
who made it.

- **By a unique id**, its outcome's message, `<chat>/<message>`. A Telegram Desktop export in JSON
  names a chat as the account does, so a creation seeded and the same heard live are one. One whose
  message is not known (an amendment's) is kept by its kind and what it is called: `<kind>:<name>`,
  or `story:<text>`.
- **What it is called** identifies it too: its exact name, emoji and all, never matched loosely (two
  names a letter apart are two things), or a story's text, its outcome naming none. A name is the
  game's at any time, so the season's earliest by a name is the one it means; a copy of the same
  name (a blueprint duplicated, equipment assembled again) is a creation of its own.
- **Each entry:** `kind`, `name`, `code` (as §5.13), `text` (a story's), `at`, `chat` and `message`
  (its outcome's, the way to its picture; none if not seen), an item's `tags` and `level` as its
  outcome told them, `source` (`live`, `export` or `amended`: how it was first known), `author`
  (`player`, a reference, §6.3, none if not known, and `via`: `seen` or `amended`) and `history`
  (each amendment: the author before, when, why).
- **The season** bounds it (`season.since`, §6.1): a creation before it is not kept; a name made
  again after a reset is a new creation, possibly another author's. A new start drops those before
  it at the next start.
- **The same creation told twice is one:** by its id; else by its kind and name or text, an
  amendment's entry whenever it was made, and within two minutes one told otherwise (a seed of an
  HTML export, which names a chat by its title; an outcome without its message id). Merged, it keeps
  the message, the earliest time, and its author: an amended one always, else one with an id.
- **A creation of a player not known** (its outcome heard, whose it is not told, §5.13) is kept as
  any other, its author's `player` none, until a seed, a replay or an amendment tells them; it takes
  no one's generator nor coins. A consumer that offers works without an author to be claimed tells
  it by that from one the game never saw created.
- **An author known by username alone** (their id not seen yet) is known by their id instead once
  the state links the two (§6.3); a reader is given the reference, and looks the username up.
- **Amendable after creation:** a creation in a private chat with the bot is never seen, so its
  author is learned later.
  `actions.amendCreation({ id? | kind + name | kind + text, player, reason, made? })` sets it, or
  adds the creation with no message when it is not kept (`made`, when it was made, if known); each
  change is kept in its `history` and announced as `loregame-state.creationAmended`, and no seed or
  replay overrides it. Checking a proof is the caller's: the state takes the amendment as given.
  Like a seed, it is handed to the state directly, not through the event log: its announcement is
  what the log keeps of it.
- **A recipe** is a creation of kind `recipe`: its `name`, `code` its level, `text` its description,
  and `gives`, the item it makes, which a consumer credits to the recipe's author when no creation
  of that item accounts for it; the game's secret until the recipe is made (§6).
- **A guardian's** `place` is the code of the place it was made at, where its player surely stood;
  none if not known. **An item made usable's** `what` and `content` are what it holds (§5.13),
  `saved` what became of its bytes, and `sought` where a content not known is looked for (§6.9). **A
  story's** `media` is its picture (§6.2), `unknown` until fetched; absent without one.
- **The migration to 0.85.0** leaves a mark in the node's store (`creations-backfill`): the next
  start reads the event log once and fills in what the state lacks of the creations in it
  (`src/backfill.ts`): a recipe's level, ingredients and `gives`; the level range of equipment a
  generator gave, on its holder's copy where none is known; and the place a guardian was made at,
  only where its player's sightings next before and next after it, each within a day, are of one
  place. Nothing known is changed, and no coin, generator or item is counted again; without the log,
  nothing is filled. A migration, not a rebuild, for the reason of 0.68.0's (§6.7).
- **The migration to 0.86.0** marks the picture of every story kept without one as not fetched
  (`unknown`), so that the start asks for it, and leaves the same mark: the next start fills in,
  from the log, the message that held what each item made usable holds, where not known, and asks
  for its bytes (§6.9).
- **The migration to 0.86.1** marks each content that is not what its confirmation names, by its
  kind or because its message was found to hold no file, as not sure, and to be looked for (§6.9):
  the next start does.
- **Recovered from the log:** a creation kept with no author whose confirmation the parser could not
  read when it came is given its player at the next start, by the refusal published for it
  (`loregame.flowRefused`, `step` `unread`), now read: of the same chat, sent before the outcome and
  at most 2 minutes, naming it (a story and an item made usable name nothing, and are not looked
  for), and of one player alone. A recipe kept without what it gives takes from its preview, found
  so, its `gives`, `code`, `text`, level and ingredients. An author known or amended never changes,
  nothing is counted again nor announced. No migration: the node looks at each start, reads the log
  only if it holds such a creation it has not looked for, and keeps the ids of those not found
  (`authors-sought`).
- **A creation at risk is told the owner** (`ctx.notify`, `src/at-risk.ts`), from live news alone:
  never from history, a catch-up, a rebuild or a backfill. What was told is kept in the node's store
  (`risks`), so that a restart repeats none.
  - **A creation kept with no known author**, once: what was made (its kind and name; a story has
    none), where, when and its id, and that its author can be set with `amendCreation`, or claimed
    by its creator. The parser has waited its 2 seconds by then (§5.13).
  - **An answer in a player's flow that no template reads** (`unread`, §5.13), once for each
    wording: names before a code, codes, numbers, players and emoji are left out of the comparison,
    and two texts that share most of their words (60%) are one wording. At most 3 are told in a day;
    the others are counted in the next notice, and told if they come again. It names the flow and
    quotes the answer, at most 200 characters, without its player's words (the event's `shown`). The
    bot's known answers, refusals and retries included, are none, nor is one replying to nothing,
    which may be no answer in a flow.
  - **One notice for both:** an answer not read waits for its flow's outcome in that chat, 15
    minutes at most, a restart included; one with no author tells of both.
- **Corrected as the messages tell it:** a creation kept with another's outcome, or another content,
  is put right by a seed's `corrections` (tools/creations-seed/README.md), each the id it is kept by
  (`was`), its kind and name, its outcome's `chat`, `message` and `at`, and its `content`. They are
  made together, so that two creations may take each other's outcome; one that names no creation
  kept so, or an outcome another creation has, is left out and logged. What they change is written
  to the node's own log as a dated fact (`loregame-state.corrected`), so that a rebuild makes them
  again. A creation's id is its outcome's message, so it changes with it.
- **Reads:** `state.creations({ player?, kind?, name?, text?, since? })`, the earliest first, by a
  player (a username in any case, or an id); `state.creation({ id? | kind + name | kind + text })`,
  one. **`loregame-state.created`** announces each new one, from live news alone.
- **Seeded from the exports** (tools/creations-seed): each creation in them, its author by the id of
  the command its confirmation replies to, none where no message ties it to one. The node merges it
  at its next start, by the rules above: one kept already takes what it lacks (what an item made
  usable holds, with the words an export adds to it).
- The migration to 0.59.0 starts it empty.
- **Rebuilt from the exports** (§6.5): a history replays every creation the exports hold, so no seed
  is needed; the amended authors are kept across it.

### 6.5 Rebuilt from the exports

The state can be **rebuilt** from Telegram Desktop exports and its own event log, as many times as
needed, instead of a seed per kind of fact (the market's, the pictures', the sightings', the
creations'): every kind at once, read by the parser of the day, so that a parser that reads more
reaches the past too.

- **The history** (tools/lore-history, `src/history.ts`): every event the real `loregame` parser
  published over the exports, from the season's start, with each exported chat's span (its first and
  last message's times), the game-bots version that read them, and a format (1). Chats are named as
  the account names them live (an HTML export's groups by `--chat`), and players by reference
  (§6.3), each username the messages or the live account's people directory (`--people`) give an id
  of by that id. **A generator's flow is left out** (`loregame.flow`, §5.13): it is the live
  parser's, which keeps those it follows in its store, and one the exports left open, the live
  parser knowing it closed, would hold the owner's commands with nothing to lift it; the rebuilt
  state takes the flows from its live log alone. **A `/usa` answered with a picture**
  (`loregame.usePicture`, §5.13) is in it, the usual HTML exports' too (MegaBotTron1999's D246 and
  D247: a message without a caption kept, its media told): the backfill of the items' pictures
  (§6.8). A `/usa` answered with a text and a link preview (§5.13) is not: the exports keep no link
  preview, so it reads as a text.
- **The season's start** is the **latest reset in the exports** (`loregame.reset`, §5.9): every
  event before it is left out, and the history's `since` is the reset's time. Exports with no reset
  (a later range) give `since: null`, and every event is kept. Taking a history, the node starts the
  season at the later of the history's `since` and the start the state held, and **drops every event
  dated before it, of the history and of its own log**, so the state accumulates again from the
  reset; the rebuilt state is not `stale` (§6.1). What it took is logged, with how many events of
  each it dropped.
- **Recovering from a reset seen live** (§6.1: the node told the owner and stopped): export the
  group (and the private chat with the bot) from before the reset to now, run lore-history on the
  exports, put the history in the node's store, clear the node's stop in the editor, and apply. The
  node rebuilds from the reset on.
- **Taken at the next start,** when the node's store holds one (`history`): the state before is kept
  as `state-before-history`, the state starts empty, and its catch-up reads the history with the
  whole log, merged in time order. The history's events take no place in the log: the cursor stays
  the log's.
- **Per fact**, a fact being a message's event of a type (its type, chat and message: the bot's
  answer it was read from, else the message itself):
  - **one the log saw edited is the log's:** the log holds more than one event of it (an inventory's
    pages turned, a shop's listing), where an export holds the message's last version alone;
  - **an ingredient picker's** (`loregame.ingredients`, §5.14) **is the log's**, read once or more:
    most of what it names is on its buttons, which an export does not keep;
  - **one both read once is the history's,** read by the parser of the day (one that pairs a
    creation with its player the live one did not), naming each person by the log's id where the log
    gives one: a dry run found an export crediting a handful of commands to senders the account
    never heard, and the live account's directory is the truth of who sent what.
  - so neither source is taken alone within a chat's span: the export alone would lose what the log
    alone read (the owner's inventory listed whole, in the private chat), and the log alone what the
    parser of the day pairs and the live one did not (a creation with its player).
- **The history adds what the log lacks:** within an exported chat's span (its first and last
  message), the facts of messages the log holds none of (said while the instance was down, or not
  read live: a parser that reads more), and the events of no message; a chat no export holds is the
  log's alone; an event of no exported chat (a rename, the bot's health) is the history's before the
  log's first event, and the log's after. So a gap in the log is filled, and nothing counts twice.
- **Kept across it**, from the state before, what no message tells: every amendment of a creation's
  author, in order, each at its own time (a creation an amendment added, added again by its first
  author; each found by its kind and name or story text, the id the rebuild gives it being the
  export's); and the pictures' entries, the places', the guardians', the stories' and the players'
  profile pictures'; and what the items made usable hold, with what became of its bytes (§6.9; the
  files stay in the store). Handed to the reducer as history: nothing is announced, and no picture
  is fetched.
- **A profile's media** (§5.5) is never an export's: an exported message tells no media, so
  tools/lore-history leaves a profile's `media` out (not told, rather than none), and a profile both
  read is given the log's.
- **Nothing is announced** of the rebuild but one `loregame-state.changed`, the catch-up's: history,
  not news (MegaBotTron1999's D83).
- **The node's own facts** in its log, the forwarded creations (an item's, §6,
  `loregame-state.forwarded`; a guardian's, §6.7, `loregame-state.guardianForwarded`), the creations
  corrected (§6.4, `loregame-state.corrected`) and the owner's answers on item names (§6.10,
  `loregame-state.names`) and on the items missing (§6.11, `loregame-state.missing`), are read with
  the log's events, each at its place in it: a rebuild keeps them as the live state did.
- **The same exports give the same state:** a rebuild is a function of the history, the log and the
  amendments. A history that does not fit (another format) is left in the store, logged, and the
  state is as it was. To undo one, put `state-before-history` back as `state` with the instance
  stopped.
- **Where it runs:** parsing the exports is offline (it needs the dev kit and the raw messages,
  which never go on the instance's volume); reducing is the live node's, from its own log, so the
  instance stays the source of truth.

### 6.6 Who discovered what

The state keeps **when each item and recipe first turned up in the game this season, and who found
it** (`discoveries`, `src/discoveries.ts`): the moment it is discovered, not the moment it is
created (§6.4). A consumer that reports the news of a new item at its creation spoils the wait for
it to drop; at its discovery, it is in the game already.

- **An item is discovered by its first owner,** whoever that is, whatever its rarity: its first drop
  for anyone, its author included (a turn's gain, an item a used one found, a level-up's reward:
  `via` `drop` or `level-up`), its first sighting in anyone's inventory listing (`inventory`), its
  first craft (`craft`), its first purchase (`purchase`, the buyer), or its first gift (`gift`, the
  giver, who owned it already, at the gift's time; the receiver is never the first owner). A shop's
  listing, a generator's outcome, a place's requirements, the ingredient picker (§5.14) and a
  creation message forwarded to another bot (§6, `actions.catalogueForwarded`) name an item, but own
  it for no one: no discovery. So an item the shop sells is discovered by its first buyer, one made
  in a private chat by its first owner, the first time it is dropped, listed, crafted, bought or
  given, and a generator the players have owned all season is no news when a turn drops one.
- **Its first ownership in a group chat** (`group`): discoveries happen in a private chat with
  @LoreGameBot too (an item first seen in a private inventory listing, first dropped on a private
  turn), and a consumer that offers items to players hides one until the game has shown it in a
  group, so that other players are not spoiled. Each item's discovery keeps the item's first
  ownership in a group chat, by the same rules as a discovery (a drop, a level-up, an inventory
  listing, a craft, a purchase, a gift; never a shop listing, a generator's outcome, a place's
  requirements, the ingredient picker or a forwarded creation), with the same fields: `at`, `by`,
  `chat`, `message`, `place`, `via`. A discovery in a group is its own (`group` equal to it); one in
  a private chat has `group: null` until the item's first ownership in a group, which sets it; no
  later one moves it, and an earlier one told out of order wins, as with the discovery. It is no new
  discovery: not announced. **A group chat** (`isGroupChat`) is a Telegram chat with a negative id
  (a group's, a supergroup's) or an IRC channel (`#…`), as the state names chats, live and in a
  history of the exports (§6.5); a private chat is the bot's `@username` or a positive id, and a
  discovery that names no chat is in none.
- **Rarities, classified** (`isSpecialRarity`, `src/rarity.ts`): a faction's ladder step (`B<n>`,
  `M<n>`, `N<n>`) or a craft's (`L<n>`) is no special item's; any other (`X`, the generators', `R+`,
  a letter alone, none told) is. The discoveries do not use it; other repositories import it as
  `@regnotron/game-bots/rarity.ts`.
- **A recipe is discovered** the first time anyone crafts it (`loregame.recipeMade`, §5.14): its
  `recipe`, as the state knows it by what it took or gave (`recipeMadeOf`: the bot's answer names
  none; none if no one recipe fits), the `item` it gave and its `rarity`, and its `story`.
- **Each entry:** `at`, `by` (a reference, §6.3: the Telegram id once known, else the username
  alone; none if not known), `chat` and `message` (the bot's answer, or its listing). Items are kept
  by their exact name, recipes by theirs (else, unknown, the item they gave's); the earliest
  discovery wins, so a replay out of order keeps the first. A discoverer known by username alone is
  known by their id instead once the state links the two (§6.3), in an item's `group` too. `place`:
  the game's place it happened at, a drop's turn's own, else the player's `location` as the state
  knew it then; none if not known. It cannot be worked out later: a player's place moves at their
  next turn. An item's entry has `via` and `group` besides (above).
- **A craft's recipe** is the one the recipes listed tell (`recipeMadeOf`), else the recipe created
  whose description the craft recites exactly.
- **The season** bounds it, as the creations (§6.4): one before `season.since` is not kept, and a
  new start drops those before it (a reset's drops nothing, §6.1).
- **Reads:** `state.discoveries({ kind?, since?, player? })`, the earliest first, each discoverer by
  the username the state last saw them with; `state.discovery({ kind, name })`, one; an item's with
  its `group`. **`loregame-state.discovery`** announces each, from live news alone (its `kind`,
  `name` and entry, its `via` included: a consumer tells a purchase's from a drop's by it; an item's
  `group`, itself or `null`; and `maybe`, the older names it may be, renamed, while the owner has
  not said, §6.10). An item's first ownership in a group after one in a private chat is no new
  discovery, and is not announced: a consumer that waits for it reads the discovery again.
- **Backfilled** by a rebuild from the exports (§6.5), `group` included: it follows from the fold,
  so a rebuild from the log and a history gives it again. The migration to 0.61.0 starts it empty.
  **The migration to 0.63.0** (`ownedFound`) finds each item an inventory the state keeps holds (the
  owner's and every player's) by its holder, at the time the state last set that holding, this
  season's alone, unless found earlier: the earliest ownership the state still knows of, since a
  holding keeps only when it was last set (its owner held it by then, if not earlier). Its `via` is
  the holding's way (`purchase`, `level-up`, `craft`, `drop`), else `inventory`; it names no chat,
  message or place (the state kept none) and announces nothing. It is a migration, not a rebuild (a
  new `reducerVersion`): the state's log alone would lose what a history of the exports (§6.5) and
  the seeds gave it. For the exact first owners, a history taken again (§6.5, tools/lore-history)
  rebuilds the state, its discoveries by this rule. **The migration to 0.76.0** (`groupFound`) gives
  each item's discovery kept without a group ownership its `group`: one whose `chat` is a group,
  itself; any other, the earliest ownership of the item in a group the state still keeps with its
  chat, a recipe's first craft (the item it gave, the crafter's, `craft`) or a page of a player's
  latest inventory listing (each item it listed, theirs at the page's time, `inventory`, no place),
  else `null`. The state keeps no chat with an inventory's holdings, the catalogue or the shop's
  history, so those tell none. It announces nothing, and the state kept before a rebuild is given it
  as the state is. It is a migration, not a rebuild, for the same reason; a history taken again
  gives the exact one.

### 6.7 The guardians

The state keeps **each guardian seen this season** (`bestiary`, `src/bestiary.ts`), and each one
whose creation message was forwarded to another bot, by its exact name, emoji and all, so that a
consumer can show the game's characters with their pictures and their authors.

- **Seen** when a generator makes it (`loregame.generated` of kind `guardian`: its level, `L<n>`,
  and its confirmation's message, a photo of it with the picture its player gave, §5.13) and when
  any player's turn fights it (`loregame.playerTurn` with a fight: the enemy its fight line names,
  its level, and the bot's answer, a photo of the enemy, §5). The enemies are the guardians, named
  as their outcome named them [M: §5].
- **Each entry:** `level`, as last told, and when (`as_of`); `first`, when first seen;
  `confirmation`, its creation's confirmation, and `fought`, its latest fight's answer, each
  `{ chat, message, at }`, the ways to its picture; and `media`, its pictures (§6.2), newest last.
- **Its picture** is fetched once, at its first sight heard live while it has none, as a place's is:
  from its confirmation when it is made, else from the first fight heard; a guardian pictured is not
  fetched again. Without the `photo` edge, where it was first seen is kept, no bytes. A failed fetch
  is tried again, bounded, and each start asks once for the picture of every guardian still without
  one, from its confirmation, else its latest fight (§6.2).
- **A forwarded creation:** a player can make a guardian in their private chat with @LoreGameBot,
  which the state never sees, then forward the bot's creation message, a photo of the guardian, to
  another bot (a consumer's attribution flow).
  `actions.bestiaryForwarded({ name, level, at, picture? })` tells the state of it: its exact name,
  emoji and all; its level, `L<n>`; the message's original time (ISO); and the message's photo, the
  core's `Media` (`{ data, mime, width?, height? }`, an image; as JSON, `data` is
  `{ "$bytes": "<base64>" }`). A guardian the bestiary lacks is added: its level, `first` and
  `as_of` that time, no `confirmation` nor `fought`, and the picture, if given. One it knows keeps
  its level, `first` and `as_of` (its level set if none was told), and is given the picture if it
  has none (no image: none kept, or only an `unknown` or an `other` entry); one pictured already is
  left as it is. The picture is kept as a fetched one is (§6.2): its bytes in the files, its entry
  `via: forwarded`, its `chat` and `message` empty (a message the account never read), `at` the
  message's time; it is then the guardian's `picture`, and no fetch is made for it. It answers
  `{ ok: true, added, pictured }`: whether it added the guardian, and whether it kept the picture as
  its. It is a dated fact of the node's own event log (`loregame-state.guardianForwarded`: the name,
  level and time, and the picture's entry, never its bytes), read back with the parser's events by
  the catch-up, so a rebuild from the log and the exports (§6.5) keeps it. One that changes nothing
  logs nothing (`{ ok: true, added: false, pictured: false }`), so a caller may replay all it knows;
  an invalid input is refused (`{ ok: false, error }`), nothing written. It names no author: the
  guardian's is its creation's.
- **Its author** is its creation's (§6.4), joined when read: the season's earliest guardian of its
  name, amendable there. One no creation names (made in a private chat the account does not read, or
  before the record) has none, a forwarded one included.
- **The season** bounds it, as the creations: a sighting before `season.since` is not kept, nor is a
  forwarded creation made before it (refused, `{ ok: false, error: 'before the season' }`), and a
  new start (a rebuild's) drops those seen only before it.
- **Read:** `state.bestiary({ name?, author? })`, the earliest first, each guardian known (seen,
  forwarded, or only created): `name`, `level`, `as_of`, `first`, `author` (a reference, §6.3; none
  if not known), `creation` (its creation's id), `place` (the code of the place it was made at, its
  creation's; none if not known), `picture` (its latest image, whose bytes `state.media({ id })`
  gives; none if none kept), `media`, `confirmation` and `fought`; `name` one by its exact name,
  `author` those a player made (their username in any case, or id).
- **The migration to 0.68.0** adds it empty and leaves a mark in the node's store
  (`bestiary-backfill`): the next start reads the event log once (the start's read the shell allows)
  for the fights and the guardians made in it, and hands them to the reducer as history. A guardian
  made before 0.68.0, whose outcome carries no `confirmation`, is given the message of its player's
  guardian flow closed at its confirmation in its chat, the latest within 15 minutes before its
  outcome (`loregame.flow`), each to one guardian. Then the picture of each guardian that has none
  is fetched from its confirmation, else its latest fight, as at every start: a message still there
  gives it, one that fails is kept as `unknown` and tried again (§6.2). A migration, not a rebuild:
  a new `reducerVersion` would rebuild the whole state from the log alone, losing what the exports'
  history gave it (§6.5). A rebuild from a history fills it from the exports too, and keeps the
  pictures across it.
- **What the record allows** [M: a dry run on the live log of 7 Dec 2026]: the log holds players'
  turns from 17 Nov 2026, their fights from 18 Nov: 399 fights of 26 guardians, 353 with the bot's
  answer known; 9 guardians made, 4 of them since the flows are logged (4 Dec), each paired with its
  confirmation. The backfill finds 33 guardians, 28 with a message to fetch their picture from (4 a
  confirmation, 24 a fight); the other 5, and the guardians the creations name made before the log
  and never fought since, get theirs at their next fight. Whether a guardian's outcome is a photo is
  not known [?] (§5.13), so it is not fetched.
- **A player's profile picture** is not sent for: the state keeps each player's as their profiles
  show it, and a module that wants it fresh sends `/info <username>` itself, through its own
  chat-out edge (§6.1).

### 6.8 The items made usable's pictures

The state keeps **the pictures the game shows of each item made usable** (`item_pictures`,
`src/item-pictures.ts`), by its exact name, so that a consumer can show an item by the game's own
picture rather than one drawn for it.

- **From a use** (`loregame.usePicture`, §5.13): the item is the one whose name the typed text
  matches among the items the catalogue knows to be usable (`[usabile]`), compared in any case,
  Unicode normalized and its spaces collapsed: those named exactly by the text, else, **by words, as
  the game matches**, those whose name holds every word of it, in any order (`gemma rossa` names
  `la gemma seminale rossa 🟥`; a single emoji typed, the item holding it). The exact name wins over
  any word match. The game matches the player's inventory, the state every item it has seen, so a
  text may match several where the game's did not (an item and its fragments, which hold its words),
  or none where the catalogue lacks it: then no picture is kept, never pinned to a guessed item, and
  **the owner is told**
  (`A /usa of "<typed>" matched no item known to be usable: its picture was not kept.`, or
  `A /usa of "<typed>" matched several usable items (<the names>): its picture was not kept.`).
  **The latest version** is kept: an edit of the answer is fetched again and replaces the picture of
  the same message.
- **From its creation** (`loregame.generated` of kind `utility`, §5.13): its `content`, the player's
  message the bot took, the image they sent with `l'immagine`, heard, or found by a search and sure
  (§6.9): one not sure is never shown as the item's. The account sees only the group and its own
  private chat with the bot, so only the creations made there.
- **Which media:** a photo is fetched through `photo` and kept as the places' are (§6.2: `image`; a
  failure `unknown`, tried again, bounded; a message found to hold no photo `other`, the owner
  told). **A link preview's picture** (§5.13: a `/usa` answered with a text whose hidden link
  Telegram previews, in a message of the bot's own, not a reply, paired with the one `/usa` waiting
  in its chat, sent at most 5 seconds before it; none kept when several wait) is fetched the same
  way, through `photo`, which downloads Telegram's copy of the preview's picture (MegaBotTron1999's
  D250; the page's address is never fetched): `image`, or `unknown` and tried again. One Telegram
  had not built yet (`pending`) is kept `unknown` and asked for as a failed fetch is, at the first
  retry (1 min) and the next ones, and at each start while not fetched. A preview found then without
  a picture is kept as `other`, **told no one**: a preview without a picture is no picture, as a
  text is (one heard without a picture is not kept at all). **Live only:** the exports keep no link
  preview (§6.5), so the backfill of the past uses does not find these. A GIF or a picture sent as a
  file, which `photo` does not fetch, is kept as `other`, and a use's is **told the owner**
  (`The picture of <item> shown by a /usa is a GIF | a picture sent as a file, which cannot be fetched: not kept.`);
  a creation's is kept whole with what the item holds (§6.9), and told no one. An audio, a text, a
  script's output is no picture. A notice is never raised for an event played back.
- **Each entry:** `{ player, media, url? }`, `player` who used it or made it usable (a reference,
  §6.3; none if not known), `media` the picture's entry (§6.2, `via` `use` or `utility`), and, a use
  shown through a link preview's, `url`, the page's URL as Telegram resolved it (none if not told;
  absent for a photo), oldest first. A later picture of the same message (an edit, a retry that
  fetched it) replaces its entry; a failed fetch never replaces one kept.
- **Read:** `state.itemPictures({ item? })`, in name order: `item`, `use` (its latest use's picture
  kept, an `image`: `{ player, at, picture, url }`; none if none), `creation` (its creation's, the
  same), and `pictures` (every entry, oldest first, with its kind). Each picture's `url` is its link
  preview's page, `null` for a photo, a creation's, or a preview whose URL was not told: a script
  may show a different picture from one use to the next (a random one, or one changed later), so
  uses of an item with different URLs showed different pictures, and a reader picks by URL as by
  time. A reader picks the latest use's, else the creation's; `state.media({ id })` gives the bytes.
- **A use is kept as soon as it is read**: the state's reducer resolves it against the catalogue as
  it is then and keeps its entry, `unknown` until its photo is fetched (or `other`, a GIF or a
  picture sent as a file), so a use read from a rebuild's history, never heard live, is kept too.
  **Each start asks once** for every use whose picture is not fetched (`unknown`: a live one whose
  fetch failed, or a past one), by its answer's message, through `photo`, one at a time, with the
  bounded retries (§6.2), and logs
  `the items' uses' pictures still wanted: <n> asked for at the start`. A start so makes one fetch
  per such use, of every item (several uses of an item are each fetched), besides the guardians'.
  The creations' pictures are not asked for again here: what each item holds is, a photo too (§6.9).
- **The backfill of the past uses**, through the usual rebuild (§6.5): a replay of the exports
  (MegaBotTron1999's D246 and D247: a message without a caption kept, its media told) hears each
  `/usa` answered with a photo, which has no caption, and the history carries it. The usual Telegram
  Desktop HTML exports do, without their media files: the answer is a message of its own, with its
  id and its reply to the command, its photo marked _not included_, enough to fetch it by its
  message id. The owner runs `npm run lore-history` on the exports of the group and of their own
  private chat with @LoreGameBot (tools/lore-history/README.md), from before the season's reset to
  now, with the game-bots version the instance runs; puts `history.json` in the `loregame-state`
  node's store; and restarts. The node rebuilds (§6.5), its pictures of the state before kept, then
  asks for each past use's photo at that start, by message id.
- **Each past use is told once, as a live one**: one whose picture is a GIF or a picture sent as a
  file, kept as `other`; one whose text names several usable items, or none, kept not at all (the
  items it names in the catalogue as the rebuild left it; none listed if it names one only now, the
  catalogue having learned it usable since); one whose message holds no photo when fetched, kept as
  `other`. A use the live log holds was told live; the uses a rebuild told are kept in the node's
  store (`past-uses-told`), and a later rebuild tells none of them again. The count is logged
  (`the past uses told the owner: <n>`).
- **Kept across a rebuild** (§6.5), as the other pictures. The migration to 0.70.0 adds the section
  empty.

### 6.9 What the items made usable hold

The state keeps **the bytes of what each item made usable holds**, whatever it is: a script, an
audio, a voice note, a video, a GIF, a picture or any other file (`src/contents.ts`). Its creation
(§6.4) has the message that held it (`content`, §5.13), whose words are the content of a text, and,
for any other kind, `saved`: `{ state, id, mime?, size?, name?, why? }`.

- **Fetched through the account**, by its message, at its creation heard live and at each start
  while still wanted, on the input `photo` of the pictures (§6.2), after them and one at a time: a
  photo by the account's `photo`, anything else by its `file` (MegaBotTron1999's D255), each asked
  where the other finds nothing, since each answers none for what is the other's. A photo kept as
  its item's picture already (§6.8) is not fetched again.
- **`state`:** `kept`, its bytes in the node's files, `sha256-<hex>`, `id` for
  `state.media({ id })`; `wanted`, still to fetch, `why` not yet; `none`, its message found to hold
  no file and no photo; `gone`, its message no longer in the chat. Once kept, a content whose
  message told no file (one of an export, or heard before its kind was told) takes its file's name,
  type and size, and its kind.
- **Never dropped without a word.** A failed fetch is tried again as a picture's is (§6.2), its last
  delay, 24 hours, again and again, since a content has no next sight; the network's own wait is
  kept if longer. A file over what the node's files may take, one or all together, is not kept and
  stays `wanted`, asked for at each start: the state sets no limit of its own. The owner is told
  (`Not kept yet: what <item> holds (message <id>): <why>`, `Not kept: …` when for good) of one over
  the space, gone, or refused, once for each reason, and of one still failing after the last retry;
  every failure is in the log. The space is the owner's to give (the node's `filesMaxMb`).
- **A content not known is looked for** (`sought`, §5.13): one never heard, one of another kind than
  its confirmation names, or one whose message turns out, once fetched, to be so or to hold no file
  (then after that message, up to the outcome). At its creation and at each start, each message id
  of its flow not heard is asked of `file`, and of `photo` for an image, one at a time, and those of
  the kind named are kept: the last is the content, the bot having asked again after an earlier one,
  `via` `search`, the others in its `others`, each with its bytes' id (`kept`), one of another kind
  first taken for it too. **It stays `unsure` in a group**, since the account tells no file's
  sender, and is sure in the owner's own chat with the bot, if alone; the words of its caption are
  not known. `sought.state` is `wanted` while still to look for, `why` what failed (tried again as a
  fetch is, or, for a message the account could not read, at the next start), and `none` once no
  message holds it, which the owner is told (`Not found: what <item> holds (<what>): <why>`). A text
  is not looked for (`none`): its words are only heard, or read from an export. A sure telling, a
  seed's or a message heard late, replaces one found or not sure.
- **The past ones** are asked for too: the migration to 0.86.0 fills the messages in from the event
  log (§6.4), and a seed of the exports (tools/creations-seed) those from before it. An export tells
  the words of a text, which the account's actions do not: a text whose words neither the log nor an
  export tells is `none`, its words not known.

### 6.10 Item names: one item renamed, or two

An admin of the game may rename an item by hand: `la torta di @alice` becomes `la torta di alice`.
The bot says nothing of it, and shows the item under its new name from then on [owner]. The state
keeps everything by an item's exact name, so the renamed item looks like a new one. But **no rule of
the game tells the two cases apart**: a new item may hold an `@`, and the game has distinct items
whose names differ only by a capital, by their spacing or by an `@` [owner]. So no name is ever
normalised, and **no two names are made one but by the owner's answer for that very pair**
(`src/item-names.ts`): joining two items is far worse than leaving one split.

- **A pair** (`names.pairs`) is two catalogued names that look alike, of the same rarity, known:
  equal in NFC, an `@` before a word's character dropped, in lower case, all their white space left
  out (a rename may take out a name's line breaks, or make them spaces). That comparison raises the
  question, and is used for nothing else. The `old` name is the one first seen earlier (a forwarded
  creation: made earlier, so that one forwarded later may be the older), the `new` the other. It is
  `open` until told, and the two are two items meanwhile; `different`, by the owner or by the game's
  own words; `same`, by the owner alone.
- **The game's words only ever tell two names apart** (`evidence`: its `rule`, and the message, chat
  and time), and settle a pair that is open. That nothing tells them apart proves nothing.
  - `created`: the new name has a creation of its own, which a rename has not: an item or equipment
    made, live or forwarded, or a recipe created that makes it. One made by the time the name was
    first seen: the game refuses a name taken (§5.13), so an item made under it later was made once
    the one first seen had lost it. A blueprint's copy, an item made usable and an amendment (§6.4)
    are no creation of a name.
  - `together`: one message of the bot's names both.
  - `after`: the bot names the old one after the new one was first seen.
  - **Only the bot's own word on an item as it is now counts** for the last two: a drop, a level-up,
    an inventory, a gift, a place's items, the shop, a purchase, a recipe's list or craft, the
    ingredient picker, the items a name typed matches. Never a player's text, a `/usa` or what it
    gives, a creation's own message, nor what a profile says is worn, whose name may be an old one
    kept. Nor a message of another rarity, where it tells one; nor one first sent before the new
    name was first seen: an edit of an older message may repeat what it said then, so the events
    read from edits say when their message was first `sent`, and one that does not proves nothing.
  - **Once the old name is given to a new item** (`recreated`: a creation of it dated after the new
    name was first seen; or after the old one was, but for equipment, which may be assembled again,
    since the game refuses a name taken), its later sightings may be that item's, and prove nothing:
    a pair told apart by one is open again.
- **The owner's answer** is `actions.answerItemNames({ old, new, answer })`: `same`, `different`, or
  `open` to be told again; any answer may be changed, the game's words' included, and evidence found
  against the owner's is kept on the pair for them to see, changing nothing. It is a dated fact of
  the node's own log (`loregame-state.names`), so a rebuild keeps it. Refused, with why: a name the
  catalogue does not list, the older name given as the newer, a name linked to another already or in
  a circle, two names that other answers tell different, or one whose old name was given to a new
  item since. Names may chain (renamed twice). Any two catalogued names may be answered of, alike or
  not.
- **What the data says** of a pair still open (`says`) is a suggestion beside it, with its reasons
  in plain words: the owner's answer alone settles it. It is read from whether the ingredient menu
  lists each name (`menu`, §6.11), and when each was named:
  - `renamed`: the menu lists the newer name and not the older, no creation of the newer is known,
    and the bot last named the older before the newer was first seen.
  - `two`: the menu lists both, or the older still; or the game's words tell them apart, where the
    owner asks again. A menu sent after the newer name was first seen that lists the older settles
    the pair by itself (`after`): only one that first showed the newer leaves both listed and the
    pair open, since a rename between two of its pages would look the same.
  - `gone`: the menu lists neither.
  - `unknown`: no look tells of one of them, with what would.
- **A pair whose answer follows from the owner's others is not asked** (`settled`), for as long as
  they stand: `links`, both names are one item's already (`same`); `missing`, they said what became
  of the older name (§6.11: removed, or still there), so the newer is another item (`different`). It
  is worked out at each read, and the pair is kept as it was: undo the other answer, and it is open
  again.
- **A link joins nothing kept.** Each record stays under the name it was seen with, and is joined
  when read (`src/linked.ts`), so a link undone gives each name exactly what it had. Every query
  answers so, every item under the name it has now, and takes any name it had: its creation is the
  original's (`named`, what it was made as; a recipe's `gave`), its first sighting, discovery and
  first ownership in a group the earliest, its pictures all of them, its rarity and tags the newest
  name's. `state.get` alone gives the records as kept, and `stats_drift` the words of its day. The
  reducer asks the links only where it compares names: an item put on or taken off, a recipe's
  ingredients, a whole listing against what was held, a `/usa`'s text, an amendment.
- **What is held is counted once.** What is gained under either name adds up; what the bot says is
  held under the new name (a page, a recipe's answer) is all of the item, whatever the old one had;
  what is lost under it, beyond what it had, comes out of what the old one had. An inventory keeps
  the last two apart from its counts (`aside`), for the names of a pair alone, until it is listed
  whole.
- **An old name given to a new item**, once the owner has made it another's: at its creation (live,
  forwarded, or a seed's), dated after the new name was first seen, what the old name had becomes
  the new one's for good (`joined`), before the creation is applied, and the new item starts with
  nothing. The answer can no longer change; the pair stays, to resolve the old name by date. A pair
  still open then is never to be made one: what each had can no longer be told apart.
- **Announced**, live: `loregame-state.itemNamesRaised` (a pair open), `itemNamesSettled` (told
  apart by the game's words) and `itemNamesAnswered` (the owner's answer, with the status `before`),
  each the pair as `state.itemNames` gives it. The other announcements are of the state as read: a
  new name of an item known is no discovery and no item new to the catalogue, and an answer is news
  of itself alone. A discovery of a name that may be an older one's still is announced, with those
  (`maybe`), so that a consumer may hold it until the pair is told. **The owner is told of each open
  pair once** (`ctx.notify`), those a start finds in one notice.
- **Reads:** `state.itemNames({ status?, name? })`, the pairs, each with when both names were first
  and last `seen` (`last_seen`: when a message of the bot's last named each catalogued item);
  `state.itemName({ name, at? })`, the name an item has now, `at` the original time of the message
  that made it: an item made under an old name after the new one was first seen is another, whether
  or not the state has heard of it; and `state.itemLinks()`, every link, which
  `currentItemName(links, name, at?)` (`@regnotron/game-bots/item-names.ts`, pure) resolves many
  names with.
- **Each start raises the pairs the catalogue holds that were never raised** (a module whose
  comparison finds more), told the owner in one notice, and only then reads the event log, for what
  it tells of those: their evidence, and when their names were last seen. No pair kept changes.
- **The migration to 0.87.0** raises the pairs of the catalogue kept, told apart by the creations it
  knows, none linked, and leaves a mark (`names-backfill`): the next start reads the event log once
  for what tells the others apart, and when each name was last seen. What was lost under a new name
  before it is not known: a count joined from both may be over until the inventory is listed whole.
  A migration, not a rebuild, for the reason of 0.68.0's (§6.7).

### 6.11 What a complete look at the ingredient menu misses

The game's author may also remove an item, merge two, or give one a name that looks nothing like the
old, and the bot says nothing of it [owner]. But `/generaricetta`'s menu lists the game's items,
page by page (§5.14), so one turned through whole shows what exists (`src/looks.ts`, the section
`looks`). **An absence decides nothing:** it raises a question, or adds a note to one, and the owner
answers. Nothing is linked, merged or marked otherwise, and no name is normalised.

- **A complete look** is one message of the menu, anyone's, in any chat heard, whose every page was
  seen with the same filter, the same count of pages and nothing selected, in any order, each page
  an edit. Pages seen with something selected count for none. A page that changed meanwhile, or
  another count of pages, starts it again. The pages seen so far are kept across a restart, of the
  eight latest looks. It is dated by when the menu was `sent`, as every edit is (§6.10), and by when
  its last page was seen (`at`).
- **It speaks of a rarity** only if it lists an item of it; with a filter, of the filter's alone, if
  it lists any (a name cut short counts there). **Never of a special rarity** (`isSpecialRarity`,
  §6.6): the menu leaves out the game's own `X` items beside players' (§5.14), and whether it does
  those of the others is not known. `state.menuLooks()` gives the latest at each rarity
  (`coverage`), with how many items it listed. What it listed is kept too, so that any name may be
  asked about since: a name of a pair (§6.10) is `listed`; `missing`, by the rules below, each name
  for itself; or `unknown`, and why. A start that finds a look kept without it (by game-bots 0.87.6)
  reads the menu's pages in the log once.
- **An item is missing** if it is of such a rarity and the menu lists none of its names (§6.10). It
  is not where anything else may explain it:
  - it is equipment, by its tags or its creation; or an item only forwarded, whose tags are not
    known;
  - a label cut short could be its own, even if it could be another's too;
  - the bot named it, or it was made, no earlier than the menu was sent.
- **A name cut short that no catalogued item explains** is `unknown`: selected in the menu, it is
  read whole, and so catalogued. One that a later look with the same filter does not list is
  dropped.
- **A pair of names still open** (§6.10) whose newer name the look lists, and not the older, is
  noted so (`look`: when, and where). Its status does not change.
- **Each item missing** (`state.missingItems({ status?, item? })`) has its `status` and since when
  (`at`), the `first` look that missed it and the `last`, when it was first and last `seen`, and its
  `candidates`: the items of its rarity first seen after it was last named, equipment left out, ten
  at most, those whose names share the most pairs of characters first (`likeness`, which orders them
  and serves nothing else), each with whether a creation of its own is known (`made`), which an item
  renamed has not.
- **The owner's answer** is `actions.answerMissingItem({ item, answer })`, changed at will:
  `removed`; `exists`, which hides it until a look begun after the answer misses it again, and asks
  again; or `open`. **One renamed is answered with `answerItemNames`** (§6.10), and leaves the list
  while the two are linked. Refused, with why: a name the catalogue does not list, one linked to
  another, and an item no look misses. It is a dated fact of the node's own log, with the looks that
  missed the item, so a rebuild keeps it, whatever looks it finds. **Several at once** are
  `actions.answerMissingItems({ answers })`: one fact, one change of the state, and one
  announcement, one refused stopping none of the others.
- **A removed item stays** in the catalogue, the holdings, the history and the creations. Its entry
  in `state.catalogue()` says when the owner answered (`removed`), for a consumer to offer it no
  more.
- **An item is missing no more**, whatever its status (`found`, how):
  - `named`: the bot states it, by §6.10's rules, in a message sent after the last look that missed
    it; for a removed one, after the owner's answer too.
  - `taken`: a creation of its name dated after that look, or the bot's word on one of that name and
    another rarity. The name is then another item's, which the catalogue keeps under the one entry a
    name has: the entry is the new item's, and says `removed` no more. Should a later look miss that
    one, it is a new question.
  - `label`: a later look lists a label that may be its own. Only one still open.
- **Announced**, live: `loregame-state.menuLookFound` (what a look found new: `items`, `unknown`,
  `pairs`), `missingItemAnswered` (with the status `before`), `missingItemsAnswered` (the `items` of
  several answers given at once, each so) and `missingItemFound` (with the status it had). **The
  owner is told** (`ctx.notify`) in one short notice per look (how many by rarity, five names at
  most), and only of what they were not told: never of a look that history completes, whose findings
  the next live look tells if it finds them still.
- **An event that says no page is of no look,** and none is worked out from it.
