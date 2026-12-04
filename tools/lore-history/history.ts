/**
 * The game's history from Telegram Desktop exports (#21, docs/game-bots.md §6.5), as
 * `loregame-state` takes it to rebuild itself: every event the replayed parser published, and each
 * exported chat's span, from the season's start: the latest reset of the game in the exports (#28).
 * Pure: the replay's events and the messages they came from.
 *
 * **Each person by their id, as live:** the live account keeps a people directory (MegaBotTron1999's
 * D167), so the parser names each player it publishes by their id too; the replay's account keeps
 * none, so its events name players by username alone. Each is given the id the messages give the
 * sender of that username (the latest heard, in any case), as the directory would, else the id the
 * usernames known (`--people`, `--state`) give it: the owner's, their own messages'. An id the
 * parser gave is kept.
 */
import { type BusEvent, type Inbound } from '@megabottron1999/core';
import { type History, HISTORY_FORMAT } from '@regnotron/game-bots/history.ts';
import { FLOW_EVENT, RESET_EVENT } from '@regnotron/game-bots/plugins/loregame.ts';

/** The parser's events, as the replay recorded them. */
const PARSER = /^loregame\./u;

/**
 * Whether a history keeps `e`: every event of the parser's but a generator's flow (#27). A flow is
 * the live parser's, which keeps the ones it follows in its store: one the exports leave open, which
 * the live parser knows closed (or never saw), would hold the owner's commands with nothing to lift
 * it; the live log alone tells the state the flows.
 */
const historical = (e: BusEvent): boolean => PARSER.test(e.type) && e.type !== FLOW_EVENT;

/**
 * The season's start in `events` (#28): the latest reset of the game the parser read
 * (`loregame.reset`, ms), none if the exports hold none.
 */
export function seasonStartOf(events: readonly BusEvent[]): number | undefined {
  let start: number | undefined;
  for (const e of events)
    if (e.type === RESET_EVENT && (start === undefined || e.t > start)) start = e.t;
  return start;
}

/**
 * The history of `events` (the replay's), read from `inbounds` (its messages, each chat named as the
 * account names it live), from the season's start, the latest reset among them (#28; all of them
 * without one): each event the parser published, and each chat's span, its first and last message's
 * times. Its `since` is the reset's time, none without one.
 */
export function historyOf(
  events: readonly BusEvent[],
  inbounds: readonly Inbound[],
  o: {
    version: string;
    made: string;
    /** The usernames known, by id: for a player no message of the exports gives an id of. */
    usernames?: Readonly<Record<string, string>>;
  }
): History {
  const since = seasonStartOf(events.filter((e) => PARSER.test(e.type)));
  const kept = (t: number): boolean => since === undefined || t >= since;
  const ids = peopleOf(inbounds, o.usernames);
  const chats: History['chats'] = {};
  for (const m of inbounds) {
    if (!kept(m.time)) continue;
    const span = Object.hasOwn(chats, m.chat) ? chats[m.chat] : undefined;
    chats[m.chat] =
      span === undefined
        ? { from: m.time, until: m.time }
        : { from: Math.min(span.from, m.time), until: Math.max(span.until, m.time) };
  }
  return {
    format: HISTORY_FORMAT,
    version: o.version,
    made: o.made,
    since: since === undefined ? null : new Date(since).toISOString(),
    chats,
    events: events
      .filter((e) => historical(e) && kept(e.t))
      .map(({ instance: _, ...e }) => withIds(e as BusEvent, ids)),
  };
}

/**
 * The usernames a copy of the live state knows, by Telegram id (its `players`, each kept by their
 * id once linked, with the username they last played as): so that the history names each player as
 * the live state does. None of a state it cannot read.
 */
export function usernamesOf(state: unknown): Record<string, string> {
  const doc = state as { state?: { players?: unknown } } | undefined;
  const players = doc?.state?.players;
  if (typeof players !== 'object' || players === null) return {};
  const out: Record<string, string> = {};
  for (const [key, p] of Object.entries(players)) {
    const name = (p as { name?: unknown } | null)?.name;
    if (/^\d+$/u.test(key) && typeof name === 'string' && name !== '') out[key] = name;
  }
  return out;
}

/**
 * The usernames the live account's people directory knows, by Telegram id (`telegram-user`'s
 * `people.json`, MegaBotTron1999's D167: everyone its messages came from, each with their current
 * username): so that the history names each sender as live. None of a list it cannot read.
 */
export function usernamesOfPeople(people: unknown): Record<string, string> {
  if (!Array.isArray(people)) return {};
  const out: Record<string, string> = {};
  for (const p of people as { id?: unknown; username?: unknown }[])
    if (typeof p?.id === 'string' && typeof p.username === 'string' && p.username !== '')
      out[p.id] = p.username;
  return out;
}

/** The history's chats mapped to the ids the account names them by live (`--chat`). */
export function withChats(
  inbounds: readonly Inbound[],
  chats: Readonly<Record<string, string>>
): Inbound[] {
  return inbounds.map((m) =>
    Object.hasOwn(chats, m.chat) ? { ...m, chat: chats[m.chat] as string } : m
  );
}

/** The people the messages name: each sender's id by their username (lower case), and the owner's. */
export interface People {
  byName: ReadonlyMap<string, string>;
  owner: string | null;
}

/**
 * The people of `inbounds`, in time order: a username's latest id wins; then `known`'s (usernames
 * by id), for those no message gives.
 */
export function peopleOf(
  inbounds: readonly Inbound[],
  known: Readonly<Record<string, string>> = {}
): People {
  const byName = new Map<string, string>();
  let owner: string | null = null;
  for (const m of [...inbounds].sort((a, b) => a.time - b.time)) {
    if (m.senderId === undefined) continue;
    if (m.own === true) owner ??= m.senderId;
    if (m.senderUsername !== undefined) byName.set(m.senderUsername.toLowerCase(), m.senderId);
  }
  for (const [id, username] of Object.entries(known))
    if (!byName.has(username.toLowerCase())) byName.set(username.toLowerCase(), id);
  return { byName, owner };
}

/**
 * `e` with each person it names by username named by id as well, where the parser gave none (as the
 * live parser's `withIds`): a player, a gift's receiver, a company's leader and members.
 */
export function withIds(e: BusEvent, people: People): BusEvent {
  const id = (name: unknown, mine: unknown, given: unknown): unknown => {
    if (typeof given === 'string') return given;
    if (mine === true) return people.owner ?? given ?? null;
    return typeof name === 'string' && name !== ''
      ? (people.byName.get(name.toLowerCase()) ?? given ?? null)
      : (given ?? null);
  };
  const out: Record<string, unknown> = { ...e };
  for (const [name, key, mine] of [
    ['playerName', 'playerId', 'owner'],
    ['toName', 'toId', 'toOwner'],
    ['leaderName', 'leaderId', ''],
  ] as const)
    if (name in e) out[key] = id(e[name], mine === '' ? false : e[mine], e[key]);
  if (Array.isArray(e['members']))
    out['members'] = (e['members'] as Record<string, unknown>[]).map((m) => ({
      ...m,
      playerId: id(m['playerName'], false, m['playerId']),
    }));
  return out as BusEvent;
}
