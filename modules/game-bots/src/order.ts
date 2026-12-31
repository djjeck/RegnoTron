/**
 * Which of two messages came first. Telegram delivers messages out of order, a bot's answer before
 * the message it answers [M: about one in ninety, by 1 or 2 ids and 159 ms at most], so the order heard
 * tells nothing: within a chat their ids do, which grow; across chats their times, to the second,
 * and only then the order heard. Pure.
 */

/** Where a message stands: its chat, its id, its time (ms), and, where kept, when it was heard. */
export interface Placed {
  chat: string;
  id: string | null | undefined;
  t: number;
  /** A count of the messages heard, this one's; none if not kept. */
  n?: number;
}

const DIGITS = /^\d+$/u;

/** Negative if `a` came before `b`, positive if after; 0 if nothing tells. */
export function compare(a: Placed, b: Placed): number {
  if (a.chat === b.chat && DIGITS.test(a.id ?? '') && DIGITS.test(b.id ?? ''))
    return Number(a.id) - Number(b.id);
  return a.t - b.t || (a.n ?? 0) - (b.n ?? 0);
}
