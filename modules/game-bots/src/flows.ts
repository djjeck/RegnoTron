/**
 * Every player's generator flow (docs/game-bots.md §5.13, #27), as the `loregame` parser follows
 * it. Pure, but for what a plugin hands it.
 *
 * A flow is the player's, across every chat the account reads, by time: while it waits for text,
 * the bot takes their messages from any chat as its input, a command too. The rules:
 *
 * - **It opens** when the bot answers the player's `/genera…` with a prompt or a picker (a picker
 *   replying to nothing, the recipe's, is the one of a player whose `/generaricetta` waits for its
 *   answer in that chat).
 * - **It closes** on the confirmation (from then on the bot answers their commands as commands), an
 *   outcome, an ending refusal, `Operazione annullata.`, or an answer to any command of theirs that
 *   is no step of a flow (direct proof they are free).
 * - **It reopens** when the bot answers a message of theirs with a refusal that keeps a flow open
 *   (`… Riprova.`, `Usa i bottoni qui sopra …`, `Manda …`): a stuck picker, whatever the bot did
 *   before.
 * - **An answer to a command that is no `/genera…`** (a `/usa`'s `Troppi oggetti trovati …`, #38) is
 *   that command's, never a step that opens or moves a flow, unless their flow waits for input and
 *   took the command as its input: as any answer to a command, it frees them.
 * - **It waits for input** while open at a prompt, a picker or a retry (`waitsForInput`): a command
 *   the owner sends then is the flow's input, not a turn (the parser does not count it as sent).
 *
 * A message of the bot's replying to a player's message is theirs; in private, the owner's. One
 * replying to nothing, in a chat of many, goes to the flow it can continue: a retry to the flow of
 * the player who wrote in that chat in the `JUST_WROTE_MS` before it (theirs, open, if one of the
 * writers has a flow it fits; else the one writer's, reopened); a picker to the player whose
 * `/genera…` of its flow waits there; a cancel to the flow open or confirmed in that chat; an
 * outcome or a refusal after the button to the flow confirmed there, two told apart by the name
 * their confirmation gave. Each within `FLOW_ACTIVE_MS` of the flow's last step. One that several
 * flows could continue is **ambiguous**: counted (`FlowHeard.ambiguous`), never guessed.
 *
 * **A refusal** (`FlowHeard.refused`, src/refusals.ts), one that ends a flow or keeps it open, is
 * told with why and its amounts for the player it is of; with the coins their confirmation said the
 * creation costs, when it comes after it.
 *
 * **Messages come out of order** (src/order.ts), a bot's before the player's it answers: a step
 * sent before its flow's last one, by their ids, moves nothing back; and one replying to a message
 * not heard, in a chat of many, is no one's until that message comes, when it is read again
 * (`takeLate`). What an item made usable holds is worked out from the messages kept, at its outcome
 * (`holding`, src/utility-content.ts), never followed step by step.
 *
 * The flood guard (`Stai calmo maschio...`) answers a command before reading it: it changes no flow.
 *
 * **Each player by their key** (game-bots 0.67.1): their stable id whenever it is known (the
 * message's sender's, or the people directory's, `keyOf`), else their username alone; the owner's
 * flow under its own key, its `player` the key the parser gives as `self` (the account's id once
 * known). A flow kept by a username moves to the id once known (`link`).
 */
import { isPrivate } from '@megabottron1999/turns/turn-parser.ts';
import { type Heard } from '#src/bans.ts';
import {
  contentOf,
  FLOOD_GUARD,
  flowCommandOf,
  type FlowKind,
  type FlowStep,
  type GeneratorStep,
  generatorStepOf,
  parseGenerated,
  parseGenerationAsked,
  SCRIPT_WHAT,
  utilityAskOf,
  type UtilityContent,
} from '#src/generators.ts';
import { compare, type Placed } from '#src/order.ts';
import { isId } from '#src/player-ref.ts';
import { parseRecipePreview } from '#src/recipes.ts';
import { type Refusal, refusalOf } from '#src/refusals.ts';
import {
  type Holding,
  holdingOf,
  scriptsRun,
  type Sent,
  type UtilityStep,
} from '#src/utility-content.ts';

/** How long before a retry replying to nothing its player wrote in its chat: "just wrote" [M]. */
export const JUST_WROTE_MS = 10_000;
/** How long after a flow's last step a message replying to nothing may continue it [M]. */
export const FLOW_ACTIVE_MS = 30 * 60_000;
/** How many messages' senders a watch remembers, the oldest forgotten first. */
const KEPT_SAID = 5000;
/** How many of the bot's messages in `/generautilizzo` flows a watch remembers. */
const KEPT_STEPS = 1000;
/** How long a step replying to a message not heard waits for it, on the messages' times. */
const LATE_MS = 10_000;
/** How many players' flows a watch keeps, the closed ones longest unchanged dropped first. */
const KEPT_FLOWS = 1000;
/** The owner's key among the flows: their username may be unknown, or change. */
const OWNER = '\u0000owner';

/** A player's flow, as the watch keeps it (and the parser, across a restart). */
export interface Flow {
  player: string;
  owner: boolean;
  /** Its command's flow; none when a shared refusal reopened it, with no flow known before. */
  flow: FlowKind | null;
  /** Open: the bot takes the player's messages as its input. */
  open: boolean;
  /** When and in which chat it last opened (ms). */
  since: number;
  chat: string;
  /** Its `/genera…` command, `<chat>\n<id>`; none if not known. */
  command: string | null;
  /** Its last step; `ended` after an outcome, an ending refusal, a cancel. */
  step: FlowStep | 'ended';
  /** When and in which chat its last step came. */
  at: number;
  where: string;
  /** Its last step's message; absent if not known. */
  message?: string;
  /** What its confirmation named, to tell two outcomes apart. */
  name: string | null;
  /** An item made usable: what its confirmation says it holds, for the same. */
  what?: string | null;
  /** The coins its confirmation said it costs, beside its generator. */
  cost?: number;
}

/** A flow as a store of 0.86.0 may keep it: a `/generautilizzo`'s latest message with it. */
type KeptFlow = Flow & { input?: UtilityContent };

/** A flow opened or closed: what the parser publishes as `loregame.flow`. */
export interface FlowNews {
  open: boolean;
  flow: FlowKind | null;
  /** The step that opened or closed it; none for an answer to a command that is no step. */
  step: FlowStep | null;
  player: string;
  owner: boolean;
}

/** A refusal of a player's flow, as the parser publishes it (`loregame.flowRefused`). */
export interface FlowRefused extends Refusal {
  /** `unread`: the bot's answer in their flow in no format known. */
  step: 'refusal' | 'retry' | 'unread';
  /** The bot's message, whole. */
  text: string;
  /** It answers their `/genera…` itself. */
  command: boolean;
  /** The coins their confirmation said it costs; none if it comes after no confirmation. */
  cost: number | null;
}

/** How a message of the bot's was given to its player. */
export type FlowHow = 'reply' | 'private' | 'writer' | 'order' | 'name';

/** What a message heard was, for the flows. */
export interface FlowHeard {
  /** A message of the bot's: the step it is, if one. */
  step?: GeneratorStep;
  /** A step of a player's flow (or an answer to their `/genera…`): whose, its flow, how told. */
  of?: { player: string; owner: boolean; flow: FlowKind | null; how: FlowHow };
  /** Replying to nothing, a step several flows could continue: how many; none chosen. */
  ambiguous?: number;
  /** A refusal (`refused`) several players' flows could be of: each of them. */
  among?: { player: string; owner: boolean }[];
  /** It replies to one of the eight commands: its flow. */
  toCommand?: FlowKind;
  /**
   * No step, it replies to nothing: whose flow it could be an answer in, each of them, as a step
   * replying to nothing goes to them (`mayAnswer`); absent for none.
   */
  mayBe?: { player: string; owner: boolean }[];
  /** No step, it replies to a message of a player whose flow is open. */
  inFlow?: true;
  /** An answer to a command of the player's that is no step of a flow. */
  answered?: { player: string; owner: boolean };
  /** A flow opened or closed. */
  news?: FlowNews;
  /** The flows kept changed: the parser keeps them. */
  changed?: true;
  /** A refusal of a player's flow (`of`): why, and its amounts. */
  refused?: FlowRefused;
}

/** A message of the bot's read again, the message it replies to heard after it. */
export interface LateStep {
  m: Heard;
  heard: FlowHeard;
}

/** A message a player sent: whose, when, and whether a command, which flow's. */
interface Said {
  key: string;
  player: string;
  owner: boolean;
  /** A command (its first word a `/`). */
  command: boolean;
  /** One of the eight: its flow. */
  kind: FlowKind | undefined;
  chat: string;
  id: string;
  t: number;
  /** When it was heard: a count. */
  n: number;
  /** What it carries; absent for a message kept without it. */
  content?: UtilityContent | undefined;
}

/**
 * A message a watch keeps across a restart (`FlowWatch.keptSaid`): what it carries too, of a player
 * in a `/generautilizzo` flow.
 */
export interface KeptSaid extends Omit<Said, 'kind' | 'n'> {
  kind?: FlowKind | undefined;
  /** A `/genera…` the bot had not answered yet. */
  waits?: boolean;
}

/** Whose a message of the bot's is, and what of theirs it answers. */
interface Whose {
  key: string;
  player: string;
  owner: boolean;
  how: FlowHow;
  /** The `/genera…` it answers, if one. */
  command?: Said;
}

/** The steps at which an open flow waits for its player's input. */
const WAITING: ReadonlySet<Flow['step']> = new Set(['prompt', 'picker', 'retry']);

/**
 * The steps that open a flow or move it on, the ones a reply to a command that is no `/genera…`
 * never is (#38): every one but the confirmation and the steps that end it.
 */
const OPENING: ReadonlySet<FlowStep> = new Set(['prompt', 'picker', 'retry', 'progress']);

/** Whether `s` can be a step of `f`'s flow. */
const fits = (s: GeneratorStep, f: Flow): boolean =>
  s.flows.length === 0 || f.flow === null || s.flows.includes(f.flow);

/** The refusal `step` is, if one, in the words of `text`, of the flow that was `was` before it. */
function refused(
  text: string,
  step: Pick<GeneratorStep, 'step'> | { step: 'unread' },
  command: boolean,
  was: Flow | undefined
): Pick<FlowHeard, 'refused'> {
  if (step.step !== 'refusal' && step.step !== 'retry' && step.step !== 'unread') return {};
  const cost = was?.step === 'confirmation' ? (was.cost ?? null) : null;
  return { refused: { ...refusalOf(text), step: step.step, text, command, cost } };
}

export class FlowWatch {
  private readonly bot: string;
  private readonly said = new Map<string, Said>();
  /** Each chat's latest players' messages, newest last. */
  private readonly writers = new Map<string, Said[]>();
  /** The `/genera…` commands the bot has not answered yet, newest last. */
  private pending: Said[] = [];
  private readonly flows: Map<string, Flow>;
  /** The bot's messages in `/generautilizzo` flows, as heard. */
  private steps: UtilityStep[] = [];
  /** The bot's steps replying to a message not heard. */
  private orphans: Heard[] = [];
  private late: LateStep[] = [];
  /** How many messages it heard. */
  private n = 0;
  private readonly keyOf: (username: string, id: string | undefined) => string;

  /**
   * `kept`: the flows it knew at its last stop (`kept()`); `keyOf`: a sender's key, their id if
   * known (by default, the message's own), else their username.
   */
  constructor(
    bot: string,
    kept: readonly KeptFlow[] = [],
    keyOf: (username: string, id: string | undefined) => string = (u, id) => id ?? u
  ) {
    this.bot = bot.toLowerCase();
    this.flows = new Map(
      kept.map(({ input: _, ...f }) => [f.owner ? OWNER : f.player, f] as const)
    );
    this.keyOf = keyOf;
    for (const { input, ...f } of kept)
      if (input !== undefined)
        this.said.set(`${input.chat}\n${input.message}`, {
          key: f.owner ? OWNER : f.player,
          player: f.player,
          owner: f.owner,
          command: input.text?.trim().startsWith('/') === true,
          kind: undefined,
          chat: input.chat,
          id: input.message,
          t: f.at,
          n: ++this.n,
          content: input,
        });
  }

  /** The usernames it keeps a player's flow by, alone (no id known yet); the owner's included. */
  usernames(): string[] {
    return [...this.flows.values()].map((f) => f.player).filter((p) => p !== '' && !isId(p));
  }

  /**
   * Every flow and message it keeps of `username` (any case) kept by `id` instead, now that the id
   * is known; the id's flow wins if both were kept. Whether a flow kept changed.
   */
  link(id: string, username: string): boolean {
    const lower = username.toLowerCase();
    const named = (p: string): boolean => !isId(p) && p.toLowerCase() === lower;
    let changed = false;
    for (const [key, f] of [...this.flows]) {
      if (!named(f.player)) continue;
      changed = true;
      if (key === OWNER) {
        this.flows.set(key, { ...f, player: id });
        continue;
      }
      this.flows.delete(key);
      if (!this.flows.has(id)) this.flows.set(id, { ...f, player: id });
    }
    // The messages remembered, in place: the pending commands are the same objects.
    for (const s of [...this.said.values(), ...[...this.writers.values()].flat(), ...this.pending])
      if (named(s.player)) {
        s.player = id;
        if (s.key !== OWNER) s.key = id;
      }
    return changed;
  }

  /** The flows it knows, to keep. */
  kept(): Flow[] {
    return [...this.flows.values()];
  }

  /**
   * The messages to keep across a restart, for an answer of the bot's that comes after it to find
   * whose it is: every `/genera…` heard in the last `FLOW_ACTIVE_MS` before `t`, and every message of
   * a player whose flow is open or awaits its outcome.
   */
  keptSaid(t: number): KeptSaid[] {
    const live = (s: Said): boolean => {
      const f = this.flows.get(s.key);
      return f !== undefined && f.step !== 'ended' && s.t >= f.since - FLOW_ACTIVE_MS;
    };
    const all = [...this.said.values()].filter(
      (s) => (s.kind !== undefined && t - s.t <= FLOW_ACTIVE_MS) || live(s)
    );
    const making = new Set(all.filter((s) => s.kind === 'utility').map((s) => s.key));
    return all.map(({ kind, n: _, content, ...s }) => ({
      ...s,
      ...(kind === undefined ? {} : { kind }),
      ...(content !== undefined && making.has(s.key) ? { content } : {}),
      ...(this.pending.some((p) => p.chat === s.chat && p.id === s.id) ? { waits: true } : {}),
    }));
  }

  /** The bot's messages to keep with them: those of the `/generautilizzo` flows of `said`. */
  keptSteps(said: readonly KeptSaid[], t: number): UtilityStep[] {
    const ids = new Set(said.map((s) => `${s.chat}\n${s.id}`));
    return this.steps.filter(
      (s) => t - s.t <= FLOW_ACTIVE_MS || (s.to !== null && ids.has(`${s.chat}\n${s.to}`))
    );
  }

  /** The messages kept at its last stop (`keptSaid`, `keptSteps`), remembered again. */
  recall(kept: readonly KeptSaid[], steps: readonly UtilityStep[] = []): void {
    for (const { waits, kind, ...s } of kept) {
      const key = `${s.chat}\n${s.id}`;
      const content = s.content ?? this.said.get(key)?.content;
      const said: Said = { ...s, kind, n: ++this.n, content };
      this.said.set(key, said);
      if (waits === true) this.pending.push(said);
    }
    this.steps.push(...steps);
    this.n = Math.max(this.n, ...steps.map((s) => s.n ?? 0));
  }

  /**
   * What the item made usable of the confirmation `id` of `chat` holds, by what was heard so far;
   * its script's trial runs up to its outcome, `until`. None of a confirmation not heard.
   */
  holding(chat: string, id: string, until?: Placed): Holding | undefined {
    const c = this.steps.find((s) => s.ask === 'confirmation' && s.chat === chat && s.id === id);
    if (c === undefined) return undefined;
    const said = this.players();
    const command =
      c.to === null
        ? said
            .filter((s) => s.kind === 'utility' && s.chat === chat && compare(s, c) < 0)
            .sort(compare)
            .at(-1)
        : said.find((s) => s.chat === chat && s.id === c.to);
    return holdingOf(c, command, said, this.steps, until);
  }

  /** The outcome `m` of the flow of the confirmation `id` was told: it is over. */
  made(id: string, m: Placed): void {
    const c = this.steps.find((s) => s.ask === 'confirmation' && s.chat === m.chat && s.id === id);
    if (c === undefined || m.id == null) return;
    this.step({ chat: m.chat, id: m.id, t: m.t, to: c.to, ask: 'over' });
  }

  /** The player whose message `id` of `chat` is, if heard. */
  whoseIs(chat: string, id: string, self: string | undefined): FlowHeard['answered'] {
    const s = this.said.get(`${chat}\n${id}`);
    if (s === undefined) return undefined;
    return { player: s.key === OWNER ? (self ?? s.player) : s.player, owner: s.owner };
  }

  /** The bot's steps read again since last asked, the message each replies to heard late. */
  takeLate(): LateStep[] {
    const late = this.late;
    this.late = [];
    return late;
  }

  /** Every player's message kept. */
  private players(): Sent[] {
    return [...this.said.values()];
  }

  /** Keeps a step of a `/generautilizzo` flow, once. */
  private step(s: UtilityStep): void {
    if (this.steps.some((x) => x.chat === s.chat && x.id === s.id)) return;
    this.steps.push({ ...s, n: ++this.n });
    if (this.steps.length > KEPT_STEPS) this.steps.shift();
  }

  /** A player's flow, the owner's unless named, if it knows one. */
  flowOf(player?: string): Flow | undefined {
    return this.flows.get(player ?? OWNER);
  }

  /**
   * Whether a player's flow, the owner's unless named, waits for their input: open at a prompt, a
   * picker or a retry. The bot then takes their next message, a command too, as the flow's input
   * (not after the confirmation, nor while it works on a file: `progress`).
   */
  waitsForInput(player?: string): boolean {
    return this.waitsFor(player ?? OWNER);
  }

  /** Whether the flow kept under `key` waits for its player's input. */
  private waitsFor(key: string): boolean {
    const f = this.flows.get(key);
    return f?.open === true && WAITING.has(f.step);
  }

  /** A command the owner's account sent (`actions.sent`), which it never hears come back. */
  sent(s: { chat: string; id?: string; command?: string; t: number }, self: string | undefined) {
    if (s.id === undefined || s.command === undefined) return;
    this.remember({
      key: OWNER,
      player: self ?? '',
      owner: true,
      command: s.command.trim().startsWith('/'),
      kind: flowCommandOf(s.command),
      chat: s.chat,
      id: s.id,
      t: s.t,
      content: contentOf({ text: s.command, chat: s.chat, id: s.id }),
    });
    this.reread(s.chat, s.id, self);
  }

  /** The bot's steps that replied to the message `id` before it was heard, read again. */
  private reread(chat: string, id: string, self: string | undefined): void {
    const theirs = this.orphans.filter((o) => o.chat === chat && o.replyTo === id);
    if (theirs.length === 0) return;
    this.orphans = this.orphans.filter((o) => !theirs.includes(o));
    for (const m of theirs) this.late.push({ m, heard: this.hear(m, self) });
  }

  /** Every message the parser reads: a player's remembered; the bot's read for the flows. */
  hear(
    m: Heard & Pick<Parameters<typeof contentOf>[0], 'media' | 'document'>,
    self: string | undefined
  ): FlowHeard {
    if (m.own === true || m.senderUsername?.toLowerCase() !== this.bot) {
      const owner = m.own === true || isPrivate(m);
      const player = owner ? (self ?? '') : this.keyOf(m.senderUsername ?? '', m.senderId);
      if (m.id === undefined || (!owner && player === '')) return {};
      const key = owner ? OWNER : player;
      this.remember({
        key,
        player,
        owner,
        command: m.text.trim().startsWith('/'),
        kind: flowCommandOf(m.text),
        chat: m.chat,
        id: m.id,
        t: m.time,
        content: contentOf({ ...m, id: m.id }),
      });
      this.reread(m.chat, m.id, self);
      return {};
    }
    const target = m.replyTo === undefined ? undefined : this.said.get(`${m.chat}\n${m.replyTo}`);
    if (target !== undefined) this.pending = this.pending.filter((p) => p !== target);
    const step = generatorStepOf(m.text);
    const ask = utilityAskOf(m.text);
    if (ask !== undefined && m.id !== undefined)
      this.step({
        chat: m.chat,
        id: m.id,
        t: m.time,
        to: m.replyTo ?? null,
        ask,
        ...(ask === 'run' ? { text: m.text } : {}),
        ...(ask === 'confirmation' ? { what: parseGenerationAsked(m.text)?.what ?? null } : {}),
      });
    const heard: FlowHeard = {
      ...(step === undefined ? {} : { step }),
      ...(target?.kind === undefined ? {} : { toCommand: target.kind }),
    };
    const name = (key: string, player: string): string =>
      key === OWNER ? (self ?? player) : player;
    if (step === undefined) {
      // A reply no step of a flow to a message of a player in one: its input, unread.
      const f = target === undefined ? undefined : this.flows.get(target.key);
      if (f?.open === true) heard.inFlow = true;
      // An answer to a command of theirs that is no step: they are free.
      if (target?.command !== true) {
        if (m.replyTo === undefined) {
          const mayBe = this.mayAnswer(m).map((x) => ({
            player: name(x.key, x.player),
            owner: x.owner,
          }));
          return mayBe.length === 0 ? heard : { ...heard, mayBe };
        }
        if (target === undefined || f?.open !== true) return heard;
        // The bot's words to their input, in no format known.
        const of = { player: name(target.key, target.player), owner: target.owner, flow: f.flow };
        return {
          ...heard,
          of: { ...of, how: 'reply' },
          ...refused(m.text, { step: 'unread' }, false, f),
        };
      }
      const who = { player: name(target.key, target.player), owner: target.owner };
      const unread =
        target.kind === undefined ? {} : refused(m.text, { step: 'unread' }, true, undefined);
      if (target.kind !== undefined) heard.of = { ...who, flow: target.kind, how: 'reply' };
      return { ...heard, ...unread, answered: who, ...this.close(target.key, m.time, self) };
    }
    if (m.text.normalize('NFC').trim() === FLOOD_GUARD) {
      // It never read the command: no flow starts, none ends.
      if (target?.kind === undefined) return heard;
      const player = name(target.key, target.player);
      heard.of = { player, owner: target.owner, flow: target.kind, how: 'reply' };
      return { ...heard, ...refused(m.text, step, true, undefined) };
    }
    if (
      target?.command === true &&
      target.kind === undefined &&
      OPENING.has(step.step) &&
      !this.waitsFor(target.key)
    ) {
      // A step replying to a command of theirs that is no `/genera…` (a `/usa`'s
      // `Troppi oggetti trovati …`, #38): that command's answer, no flow's step, unless their flow
      // waited for input and took the command as its input. They are free.
      const who = { player: name(target.key, target.player), owner: target.owner };
      return { answered: who, ...this.close(target.key, m.time, self) };
    }
    if (target === undefined && m.replyTo !== undefined && !isPrivate(m)) {
      // A reply to a message not heard, or not yet: no one's by any other sign.
      this.orphans = [...this.orphans.filter((o) => m.time - o.time <= LATE_MS), m];
      return heard;
    }
    const whose = this.whose(m, step, target, self);
    if (whose === undefined) return heard;
    if (Array.isArray(whose)) {
      const among = whose.map((w) => ({ player: name(w.key, w.player), owner: w.owner }));
      const told = refused(m.text, step, false, undefined);
      return {
        ...heard,
        ambiguous: among.length,
        ...(told.refused === undefined ? {} : { ...told, among }),
      };
    }
    const was = this.flows.get(whose.key);
    if (
      was?.message !== undefined &&
      m.id !== undefined &&
      compare({ ...m, t: m.time, id: m.id }, { chat: was.where, id: was.message, t: was.at }) < 0
    ) {
      // Sent before the flow's last step: it moves nothing back.
      const flow = whose.command?.kind ?? step.flow ?? was.flow;
      return { ...heard, of: { player: whose.player, owner: whose.owner, flow, how: whose.how } };
    }
    const told = this.apply(whose, step, m);
    if (told.of === undefined) return { ...heard, ...told };
    return { ...heard, ...told, ...refused(m.text, step, target?.kind !== undefined, was) };
  }

  /** Whose `m` is, a step of a flow: one player, each who could be (ambiguous), or none. */
  private whose(
    m: Heard,
    step: GeneratorStep,
    target: Said | undefined,
    self: string | undefined
  ): Whose | Pick<Whose, 'key' | 'player' | 'owner'>[] | undefined {
    const each = (keys: readonly string[]) =>
      keys.map((key) => {
        const f = this.flows.get(key) as Flow;
        return { key, player: f.player, owner: f.owner };
      });
    if (target !== undefined)
      return {
        key: target.key,
        player: target.key === OWNER ? (self ?? target.player) : target.player,
        owner: target.owner,
        how: 'reply',
        ...(target.kind === undefined ? {} : { command: target }),
      };
    const owner: Whose = { key: OWNER, player: self ?? '', owner: true, how: 'private' };
    if (isPrivate(m)) {
      // Replying to nothing, or to a message not heard: the owner's, if it can be.
      const f = this.flows.get(OWNER);
      const confirmed = f?.step === 'confirmation';
      if (step.step === 'outcome' || step.step === 'refusal' || step.step === 'cancel')
        return f !== undefined && (f.open || confirmed) ? owner : undefined;
      if (step.step === 'picker') {
        const asked = this.waiting(m, step).find((p) => p.key === OWNER);
        return asked === undefined ? owner : { ...owner, command: asked };
      }
      return owner;
    }
    const active = [...this.flows.entries()].filter(
      ([, f]) => f.where === m.chat && m.time - f.at <= FLOW_ACTIVE_MS
    );
    const one = (keys: readonly string[], how: FlowHow): ReturnType<typeof this.whose> => {
      if (keys.length === 0) return undefined;
      if (keys.length > 1) return each(keys);
      const f = this.flows.get(keys[0] as string) as Flow;
      return { key: keys[0] as string, player: f.player, owner: f.owner, how };
    };
    if (step.step === 'retry') {
      // The player who just wrote there: their open flow it fits, or theirs reopened.
      const wrote = new Map<string, Said>();
      for (const w of this.writers.get(m.chat) ?? [])
        if (m.time - w.t <= JUST_WROTE_MS && w.t <= m.time) wrote.set(w.key, w);
      const open = [...wrote.keys()].filter((k) => {
        const f = this.flows.get(k);
        return f?.open === true && fits(step, f);
      });
      if (open.length > 0) return one(open, 'writer');
      if (wrote.size !== 1) return wrote.size === 0 ? undefined : [...wrote.values()];
      const [w] = [...wrote.values()] as [Said];
      return {
        key: w.key,
        player: w.key === OWNER ? (self ?? w.player) : w.player,
        owner: w.owner,
        how: 'writer',
      };
    }
    if (step.step === 'picker') {
      // A player's /genera… of its flow, waiting there; else a flow at its picker there.
      const asked = this.waiting(m, step);
      const keys = [...new Set(asked.map((p) => p.key))];
      if (keys.length > 1) return keys.map((key) => asked.findLast((p) => p.key === key) as Said);
      if (keys.length === 1) {
        const p = asked.at(-1) as Said;
        return {
          key: p.key,
          player: p.key === OWNER ? (self ?? p.player) : p.player,
          owner: p.owner,
          how: 'order',
          command: p,
        };
      }
      return one(
        active.filter(([, f]) => f.open && f.step === 'picker' && fits(step, f)).map(([k]) => k),
        'order'
      );
    }
    if (step.step === 'cancel')
      return one(
        active.filter(([, f]) => f.open || f.step === 'confirmation').map(([k]) => k),
        'order'
      );
    if (step.step === 'outcome' || step.step === 'refusal') {
      const confirmed = active.filter(([, f]) => f.step === 'confirmation' && fits(step, f));
      if (confirmed.length <= 1)
        return one(
          confirmed.map(([k]) => k),
          'order'
        );
      // Told apart by the name their confirmation gave.
      const made = parseGenerated(m.text)?.name ?? null;
      const named = confirmed.filter(
        ([, f]) => made !== null && f.name !== null && (f.name === made || f.name.startsWith(made))
      );
      if (named.length === 1) return one([named[0]?.[0] as string], 'name');
      // Items made usable, by the outcome's words: a script installed, or anything else.
      const script = parseGenerated(m.text)?.script;
      const worded = confirmed.filter(
        ([, f]) => script !== undefined && f.what != null && (f.what === SCRIPT_WHAT) === script
      );
      return worded.length === 1
        ? one([worded[0]?.[0] as string], 'name')
        : each(confirmed.map(([k]) => k));
    }
    if (utilityAskOf(m.text) === 'run') {
      // A script's trial run: of a flow whose script it could be.
      const could = scriptsRun({ ...m, t: m.time, id: m.id }, this.players(), this.steps);
      return one(
        [...new Set(could.map((s) => s.key))].filter((k) => this.flows.has(k)),
        'order'
      );
    }
    return one(
      active.filter(([, f]) => f.open && fits(step, f)).map(([k]) => k),
      'order'
    );
  }

  /**
   * The players whose flow the bot's message `m`, of no step and replying to nothing, could be an
   * answer in, as its known answers of its own are: a flow confirmed in that chat (a refusal after
   * its button), or an open one whose player just wrote there (a retry); in private, the owner's,
   * open or confirmed.
   */
  private mayAnswer(m: Heard): { key: string; player: string; owner: boolean }[] {
    return [...this.flows]
      .filter(([key, f]) => {
        if (m.time - f.at > FLOW_ACTIVE_MS || (isPrivate(m) && key !== OWNER)) return false;
        if (f.step === 'confirmation') return isPrivate(m) || f.where === m.chat;
        if (!f.open) return false;
        const wrote = (this.writers.get(m.chat) ?? []).some(
          (w) => w.key === key && w.t <= m.time && m.time - w.t <= JUST_WROTE_MS
        );
        return isPrivate(m) || wrote;
      })
      .map(([key, f]) => ({ key, player: f.player, owner: f.owner }));
  }

  /** The `/genera…` commands of `step`'s flows waiting for an answer in `m`'s chat, oldest first. */
  private waiting(m: Heard, step: GeneratorStep): Said[] {
    return this.pending.filter(
      (p) =>
        p.chat === m.chat &&
        p.t <= m.time &&
        m.time - p.t <= FLOW_ACTIVE_MS &&
        (step.flows.length === 0 || (p.kind !== undefined && step.flows.includes(p.kind)))
    );
  }

  /** `step` of `who`'s flow, at `m`: the flow opened, moved on, or closed. */
  private apply(who: Whose, step: GeneratorStep, m: Heard): FlowHeard {
    const was = this.flows.get(who.key);
    if (who.command !== undefined) this.pending = this.pending.filter((p) => p !== who.command);
    const kind = who.command?.kind ?? step.flow ?? was?.flow ?? null;
    const of = { player: who.player, owner: who.owner, flow: kind, how: who.how };
    const command = who.command === undefined ? null : `${who.command.chat}\n${who.command.id}`;
    const last = {
      at: m.time,
      where: m.chat,
      ...(m.id === undefined ? {} : { message: m.id }),
    };
    const moved = (f: Flow): FlowHeard => {
      this.keep(who.key, { ...f, player: who.player, step: step.step, ...last });
      return { of, changed: true };
    };
    const opened = (): FlowHeard => {
      this.keep(who.key, {
        player: who.player,
        owner: who.owner,
        flow: kind,
        open: true,
        since: m.time,
        chat: m.chat,
        command,
        step: step.step,
        ...last,
        name: null,
      });
      return {
        of,
        changed: true,
        news: { open: true, flow: kind, step: step.step, player: who.player, owner: who.owner },
      };
    };
    const open = was !== undefined && was.open;
    switch (step.step) {
      case 'prompt':
      case 'picker':
        // A fresh flow: closed, or its command another (the player asked again).
        if (was === undefined || !was.open || (command !== null && was.command !== command))
          return opened();
        return moved(was);
      case 'retry':
        return was !== undefined && was.open ? moved(was) : opened();
      case 'progress':
        if (was !== undefined && was.open) return moved(was);
        // A trial run again, its flow confirmed already.
        return who.command === undefined && was?.step !== 'confirmation' ? {} : { of };
      case 'confirmation': {
        const asked = parseGenerationAsked(m.text);
        const name = asked?.name ?? null;
        const cost = asked?.cost ?? parseRecipePreview(m.text)?.cost ?? 0;
        const base: Flow = was ?? {
          player: who.player,
          owner: who.owner,
          flow: kind,
          open: false,
          since: m.time,
          chat: m.chat,
          command,
          step: 'confirmation',
          ...last,
          name,
        };
        this.keep(who.key, {
          ...base,
          player: who.player,
          flow: kind,
          open: false,
          step: 'confirmation',
          ...last,
          name,
          cost,
          ...(kind === 'utility' ? { what: asked?.what ?? null } : {}),
        });
        return was !== undefined && open
          ? { of, changed: true, news: this.newsOf(was, false, 'confirmation') }
          : { of, changed: true };
      }
      default: {
        // An outcome, an ending refusal, a cancel: the flow is over. One that ends no flow of theirs
        // and answers no `/genera…` (`Non possiedi l'oggetto!` to a `/usa`) is none of a flow's.
        const live = was !== undefined && (was.open || was.step === 'confirmation');
        if (!live && who.command === undefined) return {};
        if (was === undefined) return { of };
        this.keep(who.key, {
          ...was,
          player: who.player,
          open: false,
          step: 'ended',
          ...last,
        });
        return was.open
          ? { of, changed: true, news: this.newsOf(was, false, step.step) }
          : { of, changed: true };
      }
    }
  }

  /** `key`'s flow closed by an answer that is no step, if it was open. */
  private close(key: string, t: number, self: string | undefined) {
    const f = this.flows.get(key);
    if (f?.open !== true) return {};
    const player = key === OWNER ? (self ?? f.player) : f.player;
    this.keep(key, { ...f, player, open: false, at: t });
    return { changed: true as const, news: this.newsOf({ ...f, player }, false, null) };
  }

  private newsOf(f: Flow, open: boolean, step: FlowStep | null): FlowNews {
    return { open, flow: f.flow, step, player: f.player, owner: f.owner };
  }

  private keep(key: string, f: Flow): void {
    this.flows.delete(key);
    this.flows.set(key, f);
    if (this.flows.size <= KEPT_FLOWS) return;
    const oldest = [...this.flows].filter(([, x]) => !x.open).sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest !== undefined) this.flows.delete(oldest[0]);
  }

  private remember(message: Omit<Said, 'n'>): void {
    const s: Said = { ...message, n: ++this.n };
    const key = `${s.chat}\n${s.id}`;
    this.said.delete(key);
    this.said.set(key, s);
    if (this.said.size > KEPT_SAID) this.said.delete(this.said.keys().next().value as string);
    const chat = (this.writers.get(s.chat) ?? []).filter((w) => s.t - w.t <= JUST_WROTE_MS);
    chat.push(s);
    this.writers.set(s.chat, chat);
    if (s.kind !== undefined)
      this.pending = [
        ...this.pending.filter(
          (p) => !(p.key === s.key && p.chat === s.chat) && s.t - p.t <= FLOW_ACTIVE_MS
        ),
        s,
      ];
  }
}
