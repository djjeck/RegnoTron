/**
 * Who created what in Telegram Desktop exports (#20, docs/game-bots.md §6.4), as the
 * `loregame-state` node takes it: each generator's outcome the replayed parser paired with its
 * player, its author by their Telegram id. Pure: the replayed parser's events and the messages they
 * came from.
 *
 * An export gives each sender's id and display name, never a username, and the replay names a
 * player by their display name (tools/lore-check/README.md). So a creation is the author's whose
 * command its confirmation replies to: of the bot's confirmations of its kind in its chat, in the
 * 15 minutes before it, the latest replying to a command of a sender of that display name (the
 * owner's own, for the owner's). A creation no message ties to an id has no author: merged into
 * the one the state keeps, it changes none.
 *
 * An HTML export names a chat by its title, not its id: `chats` gives the id of each title, so that a
 * creation seeded has the id the state keeps the same one by live (`<chat>/<message>`: an HTML
 * export's message ids are the network's).
 */
import { type BusEvent, type Inbound } from '@megabottron1999/core';
import { type Creation } from '@regnotron/game-bots/creations.ts';
import {
  contentSchema,
  GENERATION_WAIT_MS,
  parseGenerationAsked,
  type UtilityContent,
} from '@regnotron/game-bots/generators.ts';
import { GENERATED_EVENT } from '@regnotron/game-bots/plugins/loregame.ts';

/** A seed, as `loregame-state` takes it (`creations-seed.json`, its `creationsSeedSchema`). */
export interface CreationsSeed {
  creations: Pick<
    Creation,
    'kind' | 'name' | 'code' | 'text' | 'what' | 'content' | 'at' | 'chat' | 'message' | 'author'
  >[];
}

/** What an item made usable holds, as its event tells it, its chat by its id; none if not told. */
function contentIn(e: BusEvent, chats: Record<string, string>): UtilityContent | null {
  const c = contentSchema.safeParse(e['content']);
  if (!c.success) return null;
  const named = <T extends { chat: string }>(x: T): T => ({
    ...x,
    chat: Object.hasOwn(chats, x.chat) ? (chats[x.chat] as string) : x.chat,
  });
  const { others } = c.data;
  return { ...named(c.data), ...(others === undefined ? {} : { others: others.map(named) }) };
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * The seed of `events` (the replay's), from `inbounds` (its messages), at or after `since` (ms);
 * with how many creations it read, and how many no message tied to an id.
 */
export function creationsSeedOf(
  events: readonly BusEvent[],
  inbounds: readonly Inbound[],
  since?: number,
  chats: Record<string, string> = {}
): { seed: CreationsSeed; read: number; unmatched: number } {
  let read = 0;
  let unmatched = 0;
  const byId = new Map(
    inbounds.flatMap((m) => (m.id === undefined ? [] : [[`${m.chat}\n${m.id}`, m]]))
  );
  const owner = inbounds.find((m) => m.own === true && m.senderId !== undefined)?.senderId ?? null;
  // The confirmations, by chat, each with the command it replies to.
  const asked = new Map<string, { m: Inbound; kind: string; to: Inbound }[]>();
  for (const m of inbounds) {
    const a = parseGenerationAsked(m.text);
    const to = m.replyTo === undefined ? undefined : byId.get(`${m.chat}\n${m.replyTo}`);
    if (a === undefined || to === undefined) continue;
    const list = asked.get(m.chat) ?? [];
    list.push({ m, kind: a.kind, to });
    asked.set(m.chat, list);
  }
  const creations: CreationsSeed['creations'] = [];
  for (const e of events) {
    if (e.type !== GENERATED_EVENT || (since !== undefined && e.t < since)) continue;
    read += 1;
    const chat = String(e['chat']);
    const mine = e['owner'] === true;
    // The replay names a player by username alone, its account knowing none of their ids.
    const name = str((e['player'] as { username?: unknown } | null | undefined)?.username);
    const confirmation = (asked.get(chat) ?? [])
      .filter(
        (c) =>
          c.kind === e['kind'] &&
          c.m.time <= e.t &&
          e.t - c.m.time <= GENERATION_WAIT_MS &&
          (mine ? c.to.own === true : c.to.own !== true && c.to.senderUsername === name)
      )
      .at(-1);
    const id = mine ? owner : (confirmation?.to.senderId ?? null);
    if (id === null) unmatched += 1;
    creations.push({
      kind: e['kind'] as Creation['kind'],
      name: str(e['name']),
      code: str(e['code']),
      text: str(e['text']),
      ...(e['kind'] === 'utility' ? { what: str(e['what']), content: contentIn(e, chats) } : {}),
      at: new Date(e.t).toISOString(),
      chat: Object.hasOwn(chats, chat) ? (chats[chat] as string) : chat,
      message: str(e['answer']),
      author: { player: id === null ? null : { id }, via: 'seen' },
    });
  }
  return { seed: { creations }, read, unmatched };
}
