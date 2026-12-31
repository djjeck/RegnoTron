/**
 * Whose an outcome is when no confirmation read waits for it (docs/game-bots.md §5.13): the bot
 * worded the confirmation as no template reads, or it was never heard. Pure: told from the players'
 * flows of its kind in its chat, as the flows' watch (src/flows.ts) knows them.
 *
 * - **By name, a proof:** the player typed the very name the outcome gives (a guardian's or a
 *   season's in two messages, its name and its emoji), or the bot's unread answer names it. Two
 *   players with a proof are told apart by the button just pressed alone.
 * - **By the button:** the one unread answer whose buttons the bot has just taken away.
 * - **As the only one it could be:** the one player whose flow ends at an unread answer, no other
 *   being far enough in a flow of the same kind to have made it.
 * - **Else of no one:** an author is never guessed. A player who typed another name than the
 *   outcome's did not make it.
 */
import { type FlowKind, type NextOutcome, PRESSED_MS } from '#src/generators.ts';

/** The bot's answer in a player's flow in no format known, its latest there. */
export interface Unread {
  message: string | null;
  text: string;
  t: number;
  /** It replies to a message of theirs: it is theirs for sure. */
  reply: boolean;
  /** When its buttons went (ms): pressed. */
  pressed?: number;
}

/** A player whose flow, of the outcome's kind and in its chat, is not over. */
export interface Candidate {
  key: string;
  player: string;
  owner: boolean;
  /** What their confirmation read names; none for a story's; absent if none was read. */
  confirmed?: string | null;
  unread: Unread | null;
  /** What they sent since their command, in order. */
  typed: readonly string[];
  /** Far enough in the flow for a confirmation not heard. */
  busy: boolean;
}

/** An outcome's author, and how it is known. */
export interface Claim {
  key: string;
  player: string;
  owner: boolean;
  by: 'name' | 'pressed' | 'only';
  unread: Unread | null;
  /** The unread answer's button was just pressed. */
  pressed: boolean;
}

/** The one author, or those it could be of, none chosen. */
export type Claims = { one: Claim; among?: never } | { one?: never; among: Candidate[] };

/** A name as compared: white space of any kind one space, no emoji variation mark. */
const plain = (s: string): string =>
  s.normalize('NFC').replaceAll('\uFE0F', '').replace(/\s+/gu, ' ').trim();

/** Whether `text` holds `name` whole, not as a part of a longer word. */
function holds(text: string, name: string): boolean {
  const letter = /[\p{L}\p{N}]/u;
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) {
    const before = [...text.slice(0, i)].at(-1) ?? ' ';
    const after = [...text.slice(i + name.length)][0] ?? ' ';
    if (!letter.test(before) && !letter.test(after)) return true;
  }
  return false;
}

/** Whether the player of `c` typed `name`, in one message or two running. */
const typedIt = (c: Candidate, name: string): boolean => {
  const typed = c.typed.map(plain);
  return typed.some((t, i) => t === name || (i > 0 && `${typed[i - 1] as string} ${t}` === name));
};

/** Whether the unread answer to `c` names `name`, and no longer name that `c` typed. */
const namesIt = (c: Candidate, name: string): boolean => {
  if (c.unread === null) return false;
  const text = plain(c.unread.text);
  const longer = c.typed.map(plain).some((t) => t !== name && t.includes(name) && holds(text, t));
  return holds(text, name) && !longer;
};

/**
 * Whether `c` cannot have made what is called `name`, of `kind`: what they typed is another name. A
 * blueprint is found by any part of its item's name; anything else is called as typed.
 */
function denies(c: Candidate, kind: FlowKind, name: string): boolean {
  const typed = c.typed.map(plain).filter((t) => t !== '');
  if (typed.length === 0) return false;
  return kind !== 'blueprint' || !typed.some((t) => name.includes(t));
}

/** Whether the confirmation read of `c` names `name`; equipment's may say more after it. */
const confirms = (confirmed: string, kind: FlowKind, name: string): boolean => {
  const said = plain(confirmed);
  const more = kind === 'equipment' || kind === 'blueprint';
  return said === name || (more && said.startsWith(`${name} `));
};

/** Whose the outcome `made`, told at `t`, is among `all`; none if it could be no one's. */
export function claimsOf(
  all: readonly Candidate[],
  made: { kind: FlowKind; name: string | null },
  t: number
): Claims | undefined {
  const { kind } = made;
  const name = made.name === null ? null : plain(made.name);
  const pressed = (c: Candidate): boolean => {
    const at = c.unread?.pressed;
    return at !== undefined && Math.abs(t - at) <= PRESSED_MS;
  };
  const one = (c: Candidate, by: Claim['by']): Claims => {
    const { key, player, owner, unread } = c;
    return { one: { key, player, owner, by, unread, pressed: pressed(c) } };
  };
  if (name !== null) {
    const typed = all.filter((c) =>
      c.confirmed == null ? typedIt(c, name) : confirms(c.confirmed, kind, name)
    );
    const proven =
      typed.length > 0 ? typed : all.filter((c) => c.confirmed == null && namesIt(c, name));
    const just = proven.length > 1 ? proven.filter(pressed) : proven;
    if (just[0] !== undefined && just.length === 1) return one(just[0], 'name');
    if (proven.length > 1) return { among: proven };
  }
  const could = all.filter(
    (c) => c.confirmed === undefined && (name === null || !denies(c, kind, name))
  );
  const unread = could.filter((c) => c.unread !== null);
  const just = unread.filter(pressed);
  if (just[0] !== undefined && just.length === 1) return one(just[0], 'pressed');
  // One replying to nothing may be another matter: theirs only with no other flow at all.
  const sure = unread.filter((c) => c.unread?.reply === true);
  const [only] = sure.length > 0 ? sure : unread;
  if (only === undefined) return undefined;
  const rivals = could.filter(
    (c) => c !== only && (sure.length === 0 || c.unread?.reply === true || c.busy)
  );
  return rivals.length === 0 ? one(only, 'only') : { among: [only, ...rivals] };
}

/** Whose an outcome is, of the confirmation read that waits for it and the flows' claims to it. */
export type Authorship =
  /** The confirmation's player, known or not. */
  | { by: 'confirmation' }
  | { by: 'claim'; claim: Claim }
  /** Of several, none chosen, or no one's: with nothing its confirmation says. */
  | { by: 'none' };

/**
 * Whose the outcome `next`, told at `t`, is. A confirmation read is its author's unless an answer
 * not read may be the one it follows: `known`, whether its player is; `same`, whether a claim is
 * theirs too. A claim without such an answer, of a flow whose confirmation was not heard, is none
 * against one that was.
 */
export function authorshipOf(
  next: NextOutcome,
  known: boolean,
  claims: Claims | undefined,
  same: (claim: Claim) => boolean,
  t: number
): Authorship {
  const { waiting: w, made } = next;
  const claim = claims?.one;
  if (w === undefined) return claim === undefined ? { by: 'none' } : { by: 'claim', claim };
  if (!known) return claim?.by === 'name' ? { by: 'claim', claim } : { by: 'confirmation' };
  const unread = claim === undefined ? (claims?.among ?? []) : [claim];
  if (!unread.some((c) => c.unread?.reply === true)) return { by: 'confirmation' };
  const pressed = w.pressed !== undefined && Math.abs(t - w.pressed) <= PRESSED_MS;
  if (pressed && claim?.pressed !== true) return { by: 'confirmation' };
  if (made.name !== null && w.name !== null) {
    // The confirmation names it: against it, only a proof as good.
    if (claim?.by !== 'name' || same(claim)) return { by: 'confirmation' };
    return claim.pressed && !pressed ? { by: 'claim', claim } : { by: 'none' };
  }
  if (claim === undefined) return { by: 'none' };
  if (same(claim)) return { by: 'claim', claim };
  if (pressed) return { by: 'none' };
  return claim.by !== 'only' || !next.sure ? { by: 'claim', claim } : { by: 'none' };
}
