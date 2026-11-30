/**
 * The game's history from Telegram Desktop exports (#21, docs/game-bots.md §6.5), as
 * `loregame-state` takes it to rebuild itself: every event the replayed parser published, and each
 * exported chat's span. Pure: the replay's events and the messages they came from.
 */
import { type BusEvent, type Inbound } from '@megabottron1999/core';
import { type History, HISTORY_FORMAT } from '@regnotron/game-bots/history.ts';

/** The parser's events, as the replay recorded them. */
const PARSER = /^loregame\./u;

/**
 * The history of `events` (the replay's), read from `inbounds` (its messages, each chat named as the
 * account names it live), at or after `since` (ms): each event the parser published, and each
 * chat's span, its first and last message's times.
 */
export function historyOf(
  events: readonly BusEvent[],
  inbounds: readonly Inbound[],
  o: { since?: number; version: string; made: string }
): History {
  const kept = (t: number): boolean => o.since === undefined || t >= o.since;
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
    since: o.since === undefined ? null : new Date(o.since).toISOString(),
    chats,
    events: events
      .filter((e) => PARSER.test(e.type) && kept(e.t))
      .map(({ instance: _, ...e }) => e as BusEvent),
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

/** The history's chats mapped to the ids the account names them by live (`--chat`). */
export function withChats(
  inbounds: readonly Inbound[],
  chats: Readonly<Record<string, string>>
): Inbound[] {
  return inbounds.map((m) =>
    Object.hasOwn(chats, m.chat) ? { ...m, chat: chats[m.chat] as string } : m
  );
}
