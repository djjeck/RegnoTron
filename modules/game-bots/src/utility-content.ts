/**
 * What an item made usable holds, told from the messages of its `/generautilizzo` flow
 * (docs/game-bots.md §5.13): the player's message the bot took, and its script's trial runs. Pure:
 * worked out anew from what was heard, by the messages' ids (src/order.ts), never by the order they
 * came in, so that a message heard late changes the answer to what it would have been.
 *
 * - **The content is sent between the bot's question and its confirmation:** after the last time the
 *   bot asked for it (its question, or a refusal that asks again), before the confirmation, by the
 *   player of the command. The item's name, typed before the question, never is; with the question
 *   not heard, the first text after the last request for a name is the name.
 * - **It is of the kind the confirmation names** (`what`). One of another kind is kept as not sure
 *   (`unsure`), with where to look for the right one (`sought`); of several of the right kind, the
 *   first after the question is the one, as the bot takes one and asks for no more, not sure either,
 *   the rest kept beside it (`others`).
 * - **A trial run** replying to the player's command or message is theirs. One replying to nothing
 *   is of the one flow of its chat that has a script; with several, each keeps it, not sure.
 */
import {
  type ContentKind,
  fitsWhat,
  type FlowKind,
  isWords,
  SCRIPT_WHAT,
  type Sought,
  type TrialRun,
  type TrialRuns,
  type UtilityAsk,
  type UtilityContent,
} from '#src/generators.ts';
import { compare, type Placed } from '#src/order.ts';

/** How long after its command a script's trial run replying to nothing may come. */
export const RUN_MS = 30 * 60_000;

/** A player's message, as the flows' watch remembers it (src/flows.ts). */
export interface Sent extends Placed {
  id: string;
  /** Whose: a key of the watch's. */
  key: string;
  /** One of the eight commands: its flow. */
  kind?: FlowKind | undefined;
  content?: UtilityContent | undefined;
}

/** A message of the bot's in a `/generautilizzo` flow; `over`, its outcome. */
export interface UtilityStep extends Placed {
  id: string;
  /** The message it replies to; an outcome's, its flow's command. */
  to: string | null;
  ask: UtilityAsk | 'over';
  /** A trial run's words, whole. */
  text?: string;
  /** What a confirmation names its content. */
  what?: string | null;
}

/** What an item made usable holds, as far as heard. */
export interface Holding {
  /** Its content; none if not heard. */
  content: UtilityContent | null;
  /** Its content not heard, or of another kind: where to look for it. */
  sought: Sought | null;
}

/** The commands of `chat` whose scripts the trial run `run`, replying to nothing, could be of. */
export function scriptsRun(
  run: Placed,
  said: readonly Sent[],
  steps: readonly UtilityStep[]
): Sent[] {
  const of = (c: Sent): boolean => {
    if (c.kind !== 'utility' || c.chat !== run.chat || compare(c, run) > 0) return false;
    if (run.t - c.t > RUN_MS) return false;
    const theirs = said.filter((s) => s.key === c.key && compare(s, c) > 0);
    if (theirs.some((s) => s.kind !== undefined && compare(s, run) < 0)) return false;
    const mine = steps.filter((s) => s.chat === c.chat && s.to === c.id);
    if (mine.some((s) => s.ask === 'over' && compare(s, run) < 0)) return false;
    if (mine.some((s) => s.what === SCRIPT_WHAT)) return true;
    const kinds = theirs
      .filter((s) => compare(s, run) < 0)
      .map((s): ContentKind | undefined => s.content?.kind)
      .filter((k) => k !== 'text');
    if (kinds.some((k) => k === 'script' || k === 'other')) return true;
    // The bot works on a file of theirs that was not heard.
    return kinds.length === 0 && mine.some((s) => s.ask === 'work');
  };
  return said.filter(of);
}

/** The trial runs heard, the first apart, if sure. */
function runsOf(runs: readonly TrialRun[]): TrialRuns {
  const first = runs.find((r) => r.unsure === undefined);
  const outputs = runs.filter((r) => r !== first);
  return {
    ...(first === undefined ? {} : { output: first.text }),
    ...(outputs.length === 0 ? {} : { outputs }),
  };
}

/**
 * What the item of `confirmation` holds, `command` its player's (none if not heard), from the
 * messages `said` and the bot's `steps`; its trial runs up to its outcome (`until`), once told.
 */
export function holdingOf(
  confirmation: UtilityStep,
  command: Sent | undefined,
  said: readonly Sent[],
  steps: readonly UtilityStep[],
  until?: Placed
): Holding {
  const what = confirmation.what ?? null;
  const own = said
    .filter((s) => command !== undefined && s.key === command.key && compare(s, command) > 0)
    .sort(compare);
  const mine = (s: UtilityStep): boolean =>
    s.chat === confirmation.chat &&
    (s.to === confirmation.to || own.some((o) => o.chat === s.chat && o.id === s.to));
  const inFlow = steps
    .filter((s) => mine(s) && (command === undefined || compare(s, command) > 0))
    .sort(compare);
  const before = inFlow.filter((s) => compare(s, confirmation) < 0);
  const asked = before.findLast((s) => s.ask === 'content');
  const from = asked ?? before.findLast((s) => s.ask === 'name') ?? command;
  let sent = own.filter(
    (s) =>
      s.content !== undefined &&
      compare(s, confirmation) < 0 &&
      (from === undefined || compare(s, from) > 0)
  );
  // The question not heard: the name typed is the first text.
  if (asked === undefined && sent[0]?.content?.kind === 'text') sent = sent.slice(1);
  const fitting = sent.filter((s) => fitsWhat(s.content?.kind, what));
  // With the question heard, the first after it; else the last, the bot having asked again perhaps.
  const taken = asked === undefined ? fitting.at(-1) : fitting[0];
  const others = fitting.filter((s) => s !== taken).map((s) => s.content as UtilityContent);

  const after = from ?? confirmation;
  const runs = steps
    .filter((s) => s.ask === 'run' && s.chat === confirmation.chat)
    .filter((s) => until === undefined || compare(s, until) < 0)
    .sort(compare)
    .flatMap((s): TrialRun[] => {
      const run = { message: s.id, text: s.text ?? '' };
      if (s.to !== null) return mine(s) && compare(s, after) > 0 ? [run] : [];
      const could = scriptsRun(s, said, steps);
      if (command === undefined || !could.includes(command) || compare(s, after) <= 0) return [];
      return [could.length === 1 ? run : { ...run, unsure: true }];
    });
  const told = what === null || what === SCRIPT_WHAT ? runsOf(runs) : {};

  if (taken?.content !== undefined) {
    // In another chat, in the question's very second: before it or after, nothing tells.
    const tied = asked !== undefined && taken.chat !== asked.chat && taken.t === asked.t;
    const unsure =
      others.length > 0 || tied || (asked === undefined && isWords(what))
        ? { unsure: true as const }
        : {};
    const rest = others.length === 0 ? {} : { others };
    return { content: { ...taken.content, ...told, ...unsure, ...rest }, sought: null };
  }
  const start = from?.chat === confirmation.chat ? from.id : confirmation.to;
  const { chat, id } = confirmation;
  const place = { chat, id: start, t: 0 };
  const heard = [...said, ...steps].filter(
    (s) => s.chat === chat && compare(s, place) > 0 && compare(s, confirmation) < 0
  );
  const not = [...new Set(heard.map((s) => s.id))].sort((a, b) => Number(a) - Number(b));
  const other = sent.at(-1)?.content;
  return {
    content: other === undefined ? null : { ...other, unsure: true },
    sought: start === null ? null : { chat, after: String(start), before: id, not, ...told },
  };
}
