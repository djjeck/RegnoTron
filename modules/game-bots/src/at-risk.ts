/**
 * What the owner is told of a creation at risk (docs/game-bots.md §6.4), as `loregame-state` tells
 * it, from live news alone. Pure: which notice, when, and what was told, which the node keeps.
 *
 * - **A creation kept with no author:** once, when it is made.
 * - **An answer of the bot's in a player's flow that no template reads:** once for each wording, what
 *   varies left out, and at most `A_DAY` a day, the others counted in the next one.
 * - **One notice for both:** such an answer waits for its flow's outcome, up to `RISK_WAIT_MS`. An
 *   outcome with no author tells of it with the creation; one with an author, or none, alone.
 *
 * No player's own text is quoted but a creation's name: the answer comes with what its player typed
 * taken out already (`shown`, src/flows.ts).
 */
import { FLOW_COMMANDS, type FlowKind, GENERATION_WAIT_MS } from '#src/generators.ts';

/** How long an answer not read waits for its flow's outcome. */
export const RISK_WAIT_MS = GENERATION_WAIT_MS;
/** How many answers not read are told in a day, at most. */
export const A_DAY = 3;
const DAY = 24 * 60 * 60_000;
/** How many wordings are remembered, the oldest forgotten first. */
const KEPT_WORDINGS = 200;
/** How much of an answer is quoted, in characters. */
const QUOTED = 200;
/** The share of their words two texts have in common to be one wording. */
const ALIKE = 0.6;

/** An answer not read, as the parser publishes it. */
export interface NotRead {
  chat: string;
  flow: FlowKind | null;
  /** Its text, what its player typed taken out. */
  shown: string;
  /** When it came (ms). */
  t: number;
}

/** A creation just kept with no author. */
export interface Unclaimed {
  id: string;
  kind: FlowKind;
  name: string | null;
}

/** What the node keeps across a restart. */
export interface RisksKept {
  /** Each wording told, without what varies. */
  told: string[];
  /** When each of the last day's answers was told (ms). */
  sent: number[];
  /** The wordings not told, over the day's most, since the last notice. */
  over: string[];
  /** The answers waiting for their outcome. */
  waiting: NotRead[];
}

/** `shown` without what varies: names before a code, codes, numbers, players, emoji. */
export function wordingOf(shown: string): string {
  return shown
    .normalize('NFC')
    .toLowerCase()
    .replace(/\b(stagione|oggetto|guardiano|equipaggiamento|ricetta) [^\n[]*\[/gu, '$1 [')
    .replace(/\[[^\]\n]*\]|@\w+|\d[\d.]*/gu, ' ')
    .replace(/[^\p{L}]+/gu, ' ')
    .trim();
}

/** Whether two wordings are one: most of their words are the same. */
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  const [x, y] = [new Set(a.split(' ')), new Set(b.split(' '))];
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= ALIKE;
}

/** What each kind is called to the owner. */
const CALLED: Record<FlowKind, string> = {
  item: 'the item',
  story: 'a story',
  guardian: 'the guardian',
  season: 'the season',
  utility: 'an item made usable',
  equipment: 'the equipment',
  blueprint: 'the equipment duplicated',
  recipe: 'the recipe',
};

const quoted = (shown: string): string => {
  const all = [...shown.replace(/\s+/gu, ' ').trim()];
  if (all.length === 0) return 'a message without text';
  return `“${all.length > QUOTED ? `${all.slice(0, QUOTED).join('')}…` : all.join('')}”`;
};
const flowIn = (r: NotRead): string =>
  r.flow === null ? 'a generator’s flow' : `a ${FLOW_COMMANDS[r.flow]} flow`;

/** The notices of the creations at risk, and what was told. */
export class RiskWatch {
  private told: string[];
  private sent: number[];
  private over: string[];
  private waiting: NotRead[];

  /** `kept`: what it knew at its last stop (`kept()`). */
  constructor(kept: Partial<RisksKept> = {}) {
    this.told = [...(kept.told ?? [])];
    this.sent = [...(kept.sent ?? [])];
    this.over = [...(kept.over ?? [])];
    this.waiting = [...(kept.waiting ?? [])];
  }

  kept(): RisksKept {
    const { told, sent, over, waiting } = this;
    return { told: [...told], sent: [...sent], over: [...over], waiting: [...waiting] };
  }

  /** An answer not read: whether it waits to be told, its wording not told yet nor waiting. */
  notRead(r: NotRead): boolean {
    const is = wordingOf(r.shown);
    const known = [...this.told, ...this.waiting.map((w) => wordingOf(w.shown))];
    if (known.some((k) => alike(k, is))) return false;
    this.waiting.push(r);
    return true;
  }

  /**
   * An outcome of `kind` in `chat` at `t`, the creation it made if kept with no author (`lost`): the
   * notices to send now.
   */
  outcome(
    o: { chat: string; kind: FlowKind; t: number },
    lost: Unclaimed | undefined,
    now: number
  ): string[] {
    const its = this.waiting.findLast(
      (w) => w.chat === o.chat && w.t <= o.t && (w.flow === null || w.flow === o.kind)
    );
    if (its !== undefined) this.waiting = this.waiting.filter((w) => w !== its);
    if (lost === undefined) return its === undefined ? [] : this.tell(its, now);
    const name = lost.name === null ? '' : ` “${lost.name}”`;
    const lines = [
      `No author is known for ${CALLED[lost.kind]}${name}, made in ${o.chat} at ${new Date(o.t).toISOString()} (${lost.id}). Set it with amendCreation, or let its creator claim it.`,
    ];
    if (its !== undefined) {
      this.telling(its, now);
      lines.push(
        `In ${flowIn(its)} there, the bot said what is not read yet: ${quoted(its.shown)}`
      );
      lines.push(...this.others());
    }
    return [lines.join('\n')];
  }

  /** When the first answer waiting is to be told, its outcome not come; none without one. */
  due(): number | undefined {
    const first = this.waiting[0];
    return first === undefined
      ? undefined
      : Math.min(...this.waiting.map((w) => w.t)) + RISK_WAIT_MS;
  }

  /** The notices of the answers whose wait is over at `now`. */
  tick(now: number): string[] {
    const over = this.waiting.filter((w) => now - w.t >= RISK_WAIT_MS);
    this.waiting = this.waiting.filter((w) => !over.includes(w));
    return over.flatMap((w) => this.tell(w, now));
  }

  /** The notice of `r` alone; none over the day's most: counted. */
  private tell(r: NotRead, now: number): string[] {
    this.sent = this.sent.filter((t) => now - t < DAY);
    if (this.sent.length >= A_DAY) {
      const is = wordingOf(r.shown);
      if (!this.over.some((k) => alike(k, is))) this.over.push(is);
      return [];
    }
    this.telling(r, now);
    const text = `In ${flowIn(r)} in ${r.chat}, the bot said what is not read yet: ${quoted(r.shown)}`;
    return [
      [
        text,
        'What is made after such an answer may be kept with no author.',
        ...this.others(),
      ].join('\n'),
    ];
  }

  private telling(r: NotRead, now: number): void {
    const is = wordingOf(r.shown);
    this.told = [...this.told, is].slice(-KEPT_WORDINGS);
    this.sent.push(now);
    this.over = this.over.filter((k) => !alike(k, is));
  }

  /** How many wordings were not told since the last notice, if any; counted once. */
  private others(): string[] {
    const n = this.over.length;
    this.over = [];
    return n === 0 ? [] : [`${n} other wording(s) not read were not told, over ${A_DAY} in a day.`];
  }
}
