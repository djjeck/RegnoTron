/**
 * `npm run creations-seed -- <export folder>… --owner "<display name>" --username <username>
 *  --bot "<the bot's display name>" --out <creations-seed.json> --since YYYY-MM-DD [--time-zone Europe/Rome]
 *  [--chat "<a group's title>=<its chat id>"]…`
 *
 * Replays Telegram Desktop exports through the real `loregame` parser and `loregame-state` node, as
 * lore-check does, and writes each creation in them with its author, by Telegram id: the seed
 * `loregame-state` takes at its next start (tools/creations-seed/README.md). It names players: it
 * stays on your computer, and the instance's volume.
 */
import { writeFileSync } from 'node:fs';
import { creationsSeedOf } from './seed.ts';

import { parseArgs, readExports } from '#tools/lore-check/cli.ts';
import { replayLore } from '#tools/lore-check/run.ts';

/** The arguments without `--chat <title>=<id>`, and the ids each gives a title (an HTML export's). */
export function chatsOf(argv: readonly string[]): {
  rest: string[];
  chats: Record<string, string>;
} {
  const rest: string[] = [];
  const chats: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg !== '--chat') {
      rest.push(arg);
      continue;
    }
    const v = argv[++i] ?? '';
    const eq = v.lastIndexOf('=');
    if (eq <= 0) throw new Error(`--chat needs <title>=<chat id>: ${v}`);
    chats[v.slice(0, eq)] = v.slice(eq + 1);
  }
  return { rest, chats };
}

async function main(args: readonly string[]): Promise<number> {
  const { rest: argv, chats } = chatsOf(args);
  const at = argv.indexOf('--out');
  const out = at < 0 ? undefined : argv[at + 1];
  const a = parseArgs(at < 0 ? argv : [...argv.slice(0, at), ...argv.slice(at + 2)]);
  if (typeof a === 'string' || out === undefined) {
    console.error(typeof a === 'string' ? a : 'creations-seed needs --out <file.json>');
    return 2;
  }
  const { inbounds } = readExports(a);
  console.error(`replaying ${inbounds.length} messages…`);
  const run = await replayLore(inbounds, { self: a.username });
  const { seed, read, unmatched } = creationsSeedOf(
    run.steps.map((s) => s.event),
    inbounds,
    a.since,
    chats
  );
  writeFileSync(out, JSON.stringify(seed));
  const kinds = new Map<string, number>();
  for (const c of seed.creations) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
  const ats = seed.creations.map((c) => c.at).sort();
  const authors = new Set(seed.creations.map((c) => c.author.player?.id)).size;
  console.error(
    `${out}: ${read} creation(s), ${unmatched} tied to no id, of no author; ${seed.creations.length} kept (${[...kinds].map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}) by ${authors} author(s), from ${ats[0] ?? '-'} to ${ats.at(-1) ?? '-'}`
  );
  return 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
