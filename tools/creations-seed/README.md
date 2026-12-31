# creations-seed

**Superseded** since game-bots 0.60.0 by [lore-history](../lore-history/README.md) (#21): a history
gives every kind of fact, the creations included, and can be taken again on fresh exports. The node
still takes this seed.

Builds what `loregame-state` takes from Telegram Desktop exports at its next start: **who created
what** (docs/game-bots.md §6.4), each thing a generator made, with its author by Telegram id, so
that the state's `creations` reach back before the live event log. It replays the exports through
the real `loregame` parser and `loregame-state` node, as lore-check does
(tools/lore-check/README.md), and writes one file.

```sh
npm run creations-seed -- <export folder>… --owner "<your display name>" --username <your username> \
  --bot "<the bot's display name>" --since <the season's start> --out creations-seed.json \
  [--time-zone Europe/Rome] [--chat "<a group's title>=<its chat id>"]…
```

- **The arguments** are lore-check's, and `--out`, the file written. `--since` is the season's
  start, the game's latest reset (the node's `season.since`): what came before it is left out.
- **Who is who:** an export gives each sender's id and display name, never a username. A creation is
  the author's whose command its confirmation replies to: of the bot's confirmations of its kind in
  its chat, in the 15 minutes before its outcome, the latest replying to a command of a sender of
  the player's display name (the owner's own, for the owner's). One no message ties to an id has no
  author in the seed: the node merges what it tells into the creation it keeps, whose author stays,
  or keeps it of a player not known. It prints how many it read, how many no message tied to an id,
  and those kept by kind.
- **What an item made usable holds** is in it (docs/game-bots.md §6.9): the message that held it,
  its words, and its kind as far as an export tells it. The node fetches its file by that message.
- **JSON exports** name a chat by its id, as the account does, so a creation seeded is matched to
  the same one heard live by its message. An HTML export names a chat by its title (a group renamed
  between exports by one of its titles, as lore-check merges them): give its id with `--chat` for
  each title the tool prints (repeatable, since game-bots 0.59.1), and its creations get the ids the
  state keeps them by live (an HTML export's message ids are the network's). Without it, they are
  kept by the title, and matched to those heard live by their kind and name within two minutes. Read
  the time zone right (`--time-zone`, the one the export was made in): the times decide that match,
  and the season's start.
- **Loading it:** put the file in the state's store on the instance's volume, as
  `creations-seed.json` (`/data/instances/<the loregame-state node>/creations-seed.json`), and
  restart: at its next start `loregame-state` (game-bots 0.59.0 or later) merges each creation into
  those it keeps (one kept already takes only what it lacks; an amended author is never overridden),
  and removes the file. It writes nothing else. A seed it cannot read is left in place, and logged.
- **Corrections:** a seed may also hold `corrections`, written by hand, of creations the state keeps
  wrong (docs/game-bots.md §6.4), each `{ was, kind, name, chat, message, at, content? }`; its
  `creations` may be empty. They are made at the same start, after the creations, and logged one by
  one.
- **It names players:** the file stays on your computer and the instance's volume, never in the
  repository (CLAUDE.md).
