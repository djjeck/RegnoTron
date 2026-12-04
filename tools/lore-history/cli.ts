/**
 * `npm run lore-history -- <export folder>… --owner "<display name>" --username <username>
 *  --bot "<the bot's display name>" --out <history.json> [--time-zone Europe/Rome]
 *  [--chat "<a group's title>=<its chat id>"]… [--state <a copy of the node's state.json>]
 *  [--people <a copy of the account's people.json>]`
 *
 * Replays Telegram Desktop exports through the real `loregame` parser, as lore-check does, and
 * writes every event it published from the season's start, the latest reset of the game in the
 * exports (#28), with each chat's span: the history `loregame-state` rebuilds itself from at its
 * next start (#21, tools/lore-history/README.md). It holds what players said:
 * it stays on your computer, and the instance's volume.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { historyOf, usernamesOf, usernamesOfPeople, withChats } from './history.ts';

import { chatsOf } from '#tools/creations-seed/cli.ts';
import { parseArgs, readExports } from '#tools/lore-check/cli.ts';
import { replayLore } from '#tools/lore-check/run.ts';

/** The value of `--<name> <value>`, and the arguments without it. */
export function optionOf(
  argv: readonly string[],
  name: string
): { value?: string; rest: string[] } {
  const at = argv.indexOf(`--${name}`);
  if (at < 0) return { rest: [...argv] };
  const value = argv[at + 1];
  return {
    ...(value === undefined ? {} : { value }),
    rest: [...argv.slice(0, at), ...argv.slice(at + 2)],
  };
}

async function main(args: readonly string[]): Promise<number> {
  const { rest: noChats, chats } = chatsOf(args);
  const out = optionOf(noChats, 'out');
  const state = optionOf(out.rest, 'state');
  const people = optionOf(state.rest, 'people');
  const a = parseArgs(people.rest);
  if (typeof a === 'string' || out.value === undefined || a.since !== undefined) {
    console.error(
      typeof a === 'string'
        ? a
        : out.value === undefined
          ? 'lore-history needs --out <history.json>'
          : "lore-history takes no --since: the season's start is the latest reset in the exports"
    );
    return 2;
  }
  const read = (file: string | undefined): unknown =>
    file === undefined ? undefined : JSON.parse(readFileSync(file, 'utf8'));
  // The directory's usernames are the account's current ones: they win over the state's.
  const usernames = { ...usernamesOf(read(state.value)), ...usernamesOfPeople(read(people.value)) };
  const { inbounds } = readExports(a, usernames);
  const mapped = withChats(inbounds, chats);
  console.error(
    `replaying ${mapped.length} messages, ${Object.keys(usernames).length} username(s) known…`
  );
  const run = await replayLore(mapped, { self: a.username });
  const version = (
    JSON.parse(
      readFileSync(new URL('../../modules/game-bots/package.json', import.meta.url), 'utf8')
    ) as { version: string }
  ).version;
  const history = historyOf(
    run.steps.map((s) => s.event),
    mapped,
    { version, made: new Date().toISOString(), usernames }
  );
  writeFileSync(out.value, JSON.stringify(history));
  console.error(
    history.since === null
      ? 'no reset of the game in the exports: every event kept, the state keeps its start'
      : `the season's start, the latest reset in the exports: ${history.since}; every event before it left out`
  );
  const kinds = new Map<string, number>();
  for (const e of history.events) kinds.set(e.type, (kinds.get(e.type) ?? 0) + 1);
  console.error(
    `${out.value}: ${history.events.length} event(s), game-bots ${version}; ${[...kinds]
      .sort((x, y) => y[1] - x[1])
      .map(([k, n]) => `${n} ${k.replace(/^loregame\./u, '')}`)
      .join(', ')}`
  );
  for (const [chat, span] of Object.entries(history.chats))
    console.error(
      `  ${chat}: ${new Date(span.from).toISOString()} to ${new Date(span.until).toISOString()}`
    );
  return 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
