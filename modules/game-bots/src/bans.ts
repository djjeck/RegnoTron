/**
 * @LoreGameBot's bans, as the `loregame` parser watches them (docs/game-bots.md §5, §6). Pure,
 * but for what a plugin hands it.
 *
 * A banned player gets "Sei stato bannato fino al …" to **every** message of theirs, whatever the
 * command (even another bot's, or no command), so a ban is read off any reply, in the private chat
 * (the owner's) and in the group (anybody's). The group's reply names nobody: it replies to the
 * banned player's message, so the watch remembers who sent each message it heard (`Senders`) and
 * names the player from the message replied to.
 *
 * The bot also lifts bans early [M] and says nothing when it does: a reply that is anything but a
 * ban, to a player known banned, ends their ban here (`BanWatch`).
 *
 * **Each player by their key** (game-bots 0.67.1): their stable id whenever it is known (the
 * message's sender's, or the people directory's, `keyOf`), else their username alone; the owner by
 * the key the parser gives (the account's id once known). A ban kept by a username moves to the id
 * once known (`link`), as the state's do (src/player-ref.ts).
 */
import { type Inbound, ME } from '@megabottron1999/core';
import { isPrivate } from '@megabottron1999/turns/turn-parser.ts';
import { isId } from '#src/player-ref.ts';
import { parseLoreGameBot } from '#src/replies.ts';

/** How many messages' senders are remembered per watch. */
const KEPT_SENDERS = 5000;

/** Who sent each message heard, to name the player a reply replies to; the oldest forgotten first. */
export class Senders {
  private readonly senders = new Map<string, string>();

  remember(chat: string, id: string, sender: string): void {
    const key = `${chat}\n${id}`;
    this.senders.delete(key);
    this.senders.set(key, sender);
    if (this.senders.size > KEPT_SENDERS)
      this.senders.delete(this.senders.keys().next().value as string);
  }

  of(chat: string, id: string): string | undefined {
    return this.senders.get(`${chat}\n${id}`);
  }
}

/** What a message told of a player's ban. */
export type BanNews =
  /** `owner`: the player is the account's owner. */
  | { type: 'ban'; player: string; until: number; owner: boolean }
  | { type: 'unban'; player: string; owner: boolean };

/** The fields of a message the watch reads. */
export type Heard = Pick<
  Inbound,
  | 'chat'
  | 'senderId'
  | 'senderUsername'
  | 'text'
  | 'time'
  | 'id'
  | 'replyTo'
  | 'own'
  | 'private'
  | 'media'
> & { playback?: boolean };

/**
 * The bans of the players it heard of, as the bot told them: `hear` is given every message of the
 * chats the parser reads, and gives the news a message brings, only when a ban is new, changed or
 * ended (a banned player's hundred replies are one piece of news).
 */
export class BanWatch {
  private readonly senders = new Senders();
  private readonly banned: Map<string, number>;
  private readonly bot: string;
  private readonly keyOf: (username: string, id: string | undefined) => string;

  /**
   * `kept`: the bans it knew at its last stop, `[player, until]` (a key: an id, or a username, which
   * may be anything); `keyOf`: a sender's key, their id if known (by default, the message's own).
   */
  constructor(
    bot: string,
    kept: readonly (readonly [string, number])[] = [],
    keyOf: (username: string, id: string | undefined) => string = (u, id) => id ?? u
  ) {
    this.bot = bot.toLowerCase();
    this.banned = new Map(kept);
    this.keyOf = keyOf;
  }

  /** The usernames it keeps a ban by, alone (no id known yet). */
  usernames(): string[] {
    return [...this.banned.keys()].filter((k) => !isId(k));
  }

  /**
   * The ban kept by `username` (any case) kept by `id` instead, now that the id is known; the id's
   * wins if both were kept. Whether anything moved.
   */
  link(id: string, username: string): boolean {
    const lower = username.toLowerCase();
    const k = [...this.banned.keys()].find((x) => !isId(x) && x.toLowerCase() === lower);
    if (k === undefined || k === id) return false;
    const until = this.banned.get(k) as number;
    this.banned.delete(k);
    if (!this.banned.has(id)) this.banned.set(id, until);
    return true;
  }

  /** The bans it knows, to keep. */
  entries(): [string, number][] {
    return [...this.banned];
  }

  /** Until when `player` is banned, as far as it knows (ms), if still at `now`. */
  until(player: string, now: number): number | undefined {
    const until = this.banned.get(player);
    return until !== undefined && until > now ? until : undefined;
  }

  /** The owner's key, as hear is given it: the parser's (the account's id once known), else ME. */
  static owner(self: string | undefined): string {
    return self ?? ME;
  }

  hear(m: Heard, self: string | undefined): BanNews | undefined {
    const owner = BanWatch.owner(self);
    if (m.own === true || m.senderUsername?.toLowerCase() !== this.bot) {
      const who = m.own === true ? owner : this.keyOf(m.senderUsername ?? '', m.senderId);
      if (!isPrivate(m) && m.id !== undefined && who !== '')
        this.senders.remember(m.chat, m.id, who);
      return undefined;
    }
    // The bot's: in private, the owner's; in the group, that of the message it replies to.
    const player = isPrivate(m)
      ? owner
      : m.replyTo === undefined
        ? undefined
        : this.senders.of(m.chat, m.replyTo);
    if (player === undefined) return undefined;
    const said = parseLoreGameBot(m.text);
    if (said.kind === 'banned') {
      if (said.until <= m.time || this.banned.get(player) === said.until) return undefined;
      this.banned.set(player, said.until);
      return { type: 'ban', player, until: said.until, owner: player === owner };
    }
    if (said.kind === 'unknown') return undefined;
    // The bot served them: no ban in force, whatever date it gave.
    const until = this.banned.get(player);
    if (until === undefined) return undefined;
    this.banned.delete(player);
    return until > m.time ? { type: 'unban', player, owner: player === owner } : undefined;
  }
}
