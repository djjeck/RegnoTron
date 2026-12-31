# RegnoTron

NorelecBot's game, and the turns of the other game bots of its Italian Telegram group, as modules
for [MegaBotTron1999](https://github.com/djjeck/MegaBotTron1999), a plugin-based bot shell: their
grammars, their parsers, the state they keep, and read-only tools.

RegnoTron is not affiliated with the games or their authors. It reads what the bots write and plays
nothing: there is no automation here. Its models of the games include the rules the bots apply
without announcing them, since a rule that is public levels the field.

**Status: v1-alpha.** The code is the parsers, state and tools that ran in production on an earlier,
monolithic version, now split into modules for MegaBotTron1999 (`v0.1.133`), whose loader installs
them into a running shell. Everything here changes freely until the shell's launch.

## The modules

| Module          | Provides                   | What it holds                                                                                                                                                                                                                                                                                               |
| --------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `norelec`       | `@regnotron/norelec`       | NorelecBot's game: its grammar (read and written), its parser over IRC, Telegram and Telegram exports, the game state; the `norelec` parser plugin and the `norelec-state` record                                                                                                                           |
| `norelec-tools` | `@regnotron/norelec-tools` | The map of the players' homes (`/map`) and the nuclear clock (`/nuclear_warning`), as the plugins `norelec-map` and `nuclear-clock`; imports `norelec`                                                                                                                                                      |
| `game-bots`     | `@regnotron/game-bots`     | @LoreGameBot's and @EpicLorelecBot's parser plugins (`loregame`, `epiclorelec`), `loregame-state`, the owner's state at @LoreGameBot (the inventory, the accumulo, the training, every player's turns, rest, accumulo, trainings, level, XP, profile and ban, and whether the bot is answering now, so far) |

@InventoryBot's parser plugin, `inventorybot`, is the module `inventorybot` of
[InventoryBotTron](https://github.com/djjeck/InventoryBotTron), beside the bot's grammar. Each
module has its own README. The bots' texts are quoted in Italian, as they write them; the players'
names in the tests and fixtures are made up.

## Installing a module

A module is a directory, `modules/<id>/`, of plain TypeScript files that Node runs by stripping
types, with a `module.json` (MegaBotTron1999's docs/bot-os.md D49):

```json
{
  "id": "norelec-tools",
  "version": "0.1.0",
  "api": "1",
  "provides": "@regnotron/norelec-tools",
  "imports": { "@regnotron/norelec": "^0.4.0" },
  "plugins": ["src/plugins/norelec-map.ts", "src/plugins/nuclear-clock.ts"]
}
```

A module has no npm dependencies of its own: it imports only Node, the shell's packages
(`@megabottron1999/*`), zod and other modules, all of which the shell resolves to its own copies.
The map renders its PNG through the shell's render service (`ctx.render`), not a library of its own.
Each plugin entry exports `plugins`, the plugins built from their saved config alone
(MegaBotTron1999's docs/bot-os-api.md §7.2): no factory takes a deployment's values, so every node
is data the shell's editor makes.

The owner of an instance installs a module through the shell's control API (`POST /modules`, from a
directory or a tarball, `git archive --prefix=norelec/ -o norelec.tar.gz HEAD:modules/norelec`),
with the modules it imports, and restarts it: for the map, `norelec` and `norelec-tools`. The
plugins then appear in `GET /available` and the web UI's graph, where the owner adds and wires their
nodes. Modules run with the shell's full rights, unsandboxed: install only what you have read.

**Configuration the game needs.** The shell knows no game, so its defaults are generic:

- The `norelec` node's config names the game's IRC channel (`channel`), and its edge from `irc`
  reads it; to read Telegram too (or alone), an edge from a `telegram-user` node to its `telegram`
  input reads the game's group and the private chat with the bot (`bot`, its username). A
  `norelec-state` node, bound to its events, keeps the game's record for scripts to query.
- The game bots' parsers need no config: each counts its bot's turn, which its spec names with its
  aliases (`TURN_COMMANDS` in `modules/game-bots/src/replies.ts`: @LoreGameBot's `/lore`, then
  `/avventura` and `/l`; @EpicLorelecBot's `/rompimiilcazzo`, then `/avventura`), since which
  commands are turns is the game's (the shell's bot-os.md D70, D140). A parser node saved with a
  `commands` config, as before, still runs; the key is ignored and may be removed. An edge that also
  reads the game's group has them read the turns played there. A shell `player` plays a bot through
  its readiness state (the shell's D141): @LoreGameBot's is `loregame-state`, @EpicLorelecBot's
  `epiclorelec-ready`, each bound to its parser's events and interface. It lists its bot's commands
  to play, one row each with its forms: in a group it sends the form that plays the most ready turns
  at once, the shared bare `/avventura` when several bots are ready, and on a tie the first in the
  order above, the bot's own command before `/avventura`, abbreviations last. Its season starts at
  the game's latest reset, read from the bot (since game-bots 0.65.0, the only start): a
  `loregame-state` node saved with a `season_start` config still runs; the key is ignored and may be
  removed.
- The nuclear clock posts only to the group its config names (`group`), which its chat-out edge to
  `telegram-bot` must send to, and only with its `nuclearClock` setting on.

Each module's README lists its plugins' config fields.

## Developing

MegaBotTron1999 is vendored as a git submodule, `vendor/MegaBotTron1999`, pinned to a tag (now
`v0.1.133`, with D144's message edits and D145's buttons, as labels, which a plugin asks for, D149's
files in a plugin's store, D151's photos fetched on demand, D153's `Media`, D165's `resetsAt`,
D166's module version alone, D167's sender ids, D168's people directory kept, D189's IRC login kept
in its node, D224's state a fold kept in the store, D227's queries run on the live state, D237's ids
of what an answer sent, D246's and D247's export media without a caption kept and described, JSON
and HTML, D248's pairing a turn parser must declare, with a bot message that pairs with no send held
a moment for one told late, D250's link preview of a message, its picture fetched through `photo`,
and D255's files of a message fetched through `file`), or to a commit past it when the modules need
a change not tagged yet. The shell's packages are workspaces here, beside the modules, which are
workspaces too (each `@regnotron/<id>`, with `exports` `./*` → `./src/*`), so that imports and tests
resolve as the loader will resolve them.

```sh
git clone --recurse-submodules https://github.com/djjeck/RegnoTron.git
cd RegnoTron
nvm use && npm ci
npm run validate   # tests with coverage, types, lint, formatting
```

`npm run lore-check -- <export folders> …` replays exports of @LoreGameBot (the private chat and the
group) through the real `loregame` and `loregame-state` nodes, and reports how much the grammar read
and whether the state agrees with the bot: [tools/lore-check/README.md](tools/lore-check/README.md).
The exports and the report stay local. `npm run market-seed -- <export folders> … --out <file>`
replays them the same way and writes the market's history, for `loregame-state` to take once:
[tools/market-seed/README.md](tools/market-seed/README.md); the file stays local, and on the
instance's volume. `npm run media-seed -- <export folders> … --out <file>` writes the places'
pictures the exports hold, for `loregame-state` to take at its next start:
[tools/media-seed/README.md](tools/media-seed/README.md); the same.
`npm run sightings-seed -- <export folders> … --since <the season's start> --out <file>` writes each
player's ladder steps seen, by Telegram id, for `loregame-state` to take at its next start:
[tools/sightings-seed/README.md](tools/sightings-seed/README.md); the same.
`npm run creations-seed -- <export folders> … --since <the season's start> --out <file>` writes who
created what, each author by Telegram id, for `loregame-state` to take at its next start:
[tools/creations-seed/README.md](tools/creations-seed/README.md); the same.
`npm run lore-history -- <export folders> … --out <file>` writes every event the parser reads in
them from the season's start, the latest reset of the game they hold (since game-bots 0.64.0), for
`loregame-state` to rebuild itself from, with its log, at its next start (since game-bots 0.60.0,
superseding the sightings' and creations' seeds; run it again whenever there is more to backfill):
[tools/lore-history/README.md](tools/lore-history/README.md); the same.

To take newer shell code, move the submodule to a newer tag of MegaBotTron1999 and commit the new
pin with the lockfile.
`node vendor/MegaBotTron1999/packages/core/tools/modules.ts modules/norelec modules/norelec-tools modules/game-bots`
loads the modules as an instance does, and exits 1 if one is refused. See [CLAUDE.md](CLAUDE.md) for
the repository's rules, and `docs/` for the game: [the rules](docs/game-rules.md),
[NorelecBot's messages and the parser](docs/bot-protocol.md), and
[the other game bots](docs/game-bots.md).

## Licence

MIT ([LICENSE](LICENSE)). The bundled font, IBM Plex Mono, is under the SIL Open Font License
(`modules/norelec-tools/src/map/fonts/OFL.txt`).
