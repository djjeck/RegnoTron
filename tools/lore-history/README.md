# lore-history

Builds the history `loregame-state` rebuilds itself from (docs/game-bots.md §6.5, #21): **every
event** the real `loregame` parser publishes over Telegram Desktop exports, with each exported
chat's span. Put in the node's store, it is taken at the next start: the state starts empty and
reduces the history and its own event log together, so that it reaches back before the live log,
fills a gap in it the exports cover, and adds what the parser of the day reads that the live one did
not. A message the live log saw edited stays the log's (since game-bots 0.60.2: an export holds its
last version alone), and who sent a message is the live account's where the log knows their id. Run
it again, on fresh exports, whenever there is more to backfill.

```sh
npm run lore-history -- <export folder>… --owner "<your display name>" --username <your username> \
  --bot "<the bot's display name>" --since <the season's start> --out history.json \
  [--time-zone Europe/Rome] [--chat "<a group's title>=<its chat id>"]… \
  [--state <a copy of the node's state.json>] [--people <a copy of the account's people.json>]
```

- **The arguments** are lore-check's, and `--out`, the file written. `--since` is the season's
  start, as the node's `season_start`: what came before it is left out. Export the private chat with
  the bot too, if its turns should reach back as well: a chat no export holds is the log's alone.
- **Chats, as the account names them live:** a JSON export names a chat by its id, as the account
  does. An HTML export names it by its title: give its id with `--chat` (repeatable), or its events
  are kept under the title, a chat the live log never names, and the log's events of it are kept
  too. The private chat with the bot is `@LoreGameBot`, as live.
- **Players, as the live state names them:** an export gives each sender's id and display name,
  never a username. With `--people` (a copy of the account's people directory, `telegram-user`'s
  `people.json`, MegaBotTron1999's D167), each sender it knows is named by their current username;
  with `--state` (a copy of the node's `state.json`), each player the live state knows by their id,
  by the username it knows (the directory's first); the others by their display name. A player the
  bot names by a username no message of the exports gives an id of takes the id those usernames give
  it; one none gives is kept by that name, as live. The state keys players by id (§6.3), so a
  display name is only what it shows until a username is heard.
- **Each person by their id, as live:** the live account keeps a people directory (MegaBotTron1999's
  D167), so the live parser names each player by their id too. The replay's account keeps none, so
  the tool gives each event's players (and a gift's receiver, a company's leader and members) the id
  the exports give the sender of that name, the latest heard; the owner's, their own messages'.
  Without it the state would key them by name, apart from their live entries.
- **The time zone** (`--time-zone`, the one a macOS export was made in) decides each message's time,
  so each event's, and so where it falls among the log's.
- **What it prints:** the events by type, and each chat's span: its first and last message's times.
  Within that span, the node takes from the history every fact but those its log saw edited, and the
  events of no message; outside it, the log alone.
- **Loading it:** put the file in the node's store on the instance's volume, as `history.json`
  (`/data/instances/<the loregame-state node>/history.json`, owned by the instance's user), and
  restart. At its next start `loregame-state` (game-bots 0.60.0 or later) keeps its state as
  `state-before-history.json`, rebuilds from the history and its whole log, gives the rebuilt state
  what no message tells (every amendment of an author, in order; the places' pictures' entries,
  their files kept), announces nothing, logs what it took, and removes the file. A history it cannot
  read is left in place, and logged; the state is as it was. To undo a rebuild, stop the instance,
  put `state-before-history.json` back as `state.json`, and start it.
- **Where to run it:** wherever the exports are, with the game-bots version the instance runs (the
  file names it): on your computer, or on the instance's host in a throwaway container. The exports
  never go on the volume, only the history: the parser's events, as its live log holds them.
- **It names players and holds what they said:** the file stays on your computer and the instance's
  volume, never in the repository (CLAUDE.md).

It supersedes `creations-seed` and `sightings-seed`, which each give one kind of fact once: a
history gives every kind, every time. The node still takes their seeds.
