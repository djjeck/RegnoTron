/**
 * A `/usa`'s answer that replies to nothing (#37, docs/game-bots.md §5.13), out of everything the
 * `loregame` parser hears. Pure, but for what a plugin hands it.
 *
 * An item made usable whose script answers with a text hiding a link to its picture (#36) is
 * answered by @LoreGameBot with a message of its own, not a reply to the `/usa`, in the same second
 * as the command [M]. A photo's answer replies to the command, and is paired by its reply
 * (src/plugins/loregame.ts); this watch pairs the other, as the accumulo's answers are
 * (`src/answer-watch.ts`, the parser's own pairing of the bot's standalone answers, as the shell's
 * D248 is of the owner's sends): every player's `/usa` heard, bare or addressed to the bot, and the
 * owner's told, waits; a reply to it, whatever it says (a photo, a refusal), ends its wait; a
 * message of the bot's own whose link preview shows a picture, or may once built, answers the one
 * `/usa` waiting in its chat sent at most `USE_WINDOW_MS` (5 s, real time) before it. With several
 * waiting, it is none's: the bot answers a `/usa` in other ways too (a text, an audio), which never
 * end its wait, so their order tells nothing; a `/usa` older than the window no longer counts as
 * waiting, since players send them in bursts (seven in under two minutes, live), and a wider
 * window would find several waiting often, missing the pictures. With none, it is held a moment
 * (2 s, 5 messages) for a command heard late (#16), in the group; in private it is none's.
 */
import { AnswerWatch, type Asked, type LateAnswer, type PlayerAnswer } from '#src/answer-watch.ts';
import { type Heard } from '#src/bans.ts';
import { previewPictureOf, USE_COMMAND } from '#src/generators.ts';

/** A link preview's picture, as `previewPictureOf` tells it. */
export type PreviewPicture = NonNullable<ReturnType<typeof previewPictureOf>>;

/** A `/usa`'s standalone answer, paired: whose, and the command's message id. */
export interface UseAnswer extends PlayerAnswer<PreviewPicture> {
  /** The `/usa`'s message id in its chat. */
  command: string;
}

/**
 * How long after a `/usa` its standalone answer may come (ms, real time): live, in the same second
 * [M]. The shell's pairing window (2 min) would hold the `/usa`s answered otherwise too long.
 */
export const USE_WINDOW_MS = 5_000;

/** How many paired answers a watch remembers, for their edits. */
const KEPT_ANSWERS = 500;

export class UseWatch extends AnswerWatch<PreviewPicture> {
  private readonly answers = new Map<string, UseAnswer>();

  constructor(bot: string) {
    super({
      bot,
      commands: [USE_COMMAND],
      args: true,
      // A reply is paired by its reply (the plugin's); it only ends the wait of the `/usa` it
      // answers. A message of the bot's own is an answer only with a preview's picture.
      parse: (_, m) => (m.replyTo === undefined ? (previewPictureOf(m) ?? undefined) : undefined),
      ownerless: () => false,
      alone: USE_WINDOW_MS,
    });
  }

  /** The answer `reply` to `command`: as any watch's, with the command's id; none without it. */
  protected override whose(
    command: Asked,
    reply: PreviewPicture,
    time: number
  ): UseAnswer | undefined {
    const a = super.whose(command, reply, time);
    return a === undefined || command.id === undefined ? undefined : { ...a, command: command.id };
  }

  /** The `/usa` `m` answers, if it is the bot's standalone answer to one; every message heard. */
  override answer(m: Heard, self: string | undefined, input = false): UseAnswer | undefined {
    const a = super.answer(m, self, input) as UseAnswer | undefined;
    if (a !== undefined) this.remember(m, a);
    return a;
  }

  /** The answers paired late, with a `/usa` heard after them (#16). */
  override takeLate(): (LateAnswer<PreviewPicture> & { answer: UseAnswer })[] {
    const late = super.takeLate() as (LateAnswer<PreviewPicture> & { answer: UseAnswer })[];
    for (const l of late) this.remember(l.message, l.answer);
    return late;
  }

  /** The `/usa` the bot's message `id` of `chat` was paired with: an edit of it answers it too. */
  paired(chat: string, id: string): UseAnswer | undefined {
    return this.answers.get(`${chat}\n${id}`);
  }

  private remember(m: Heard, a: UseAnswer): void {
    if (m.id === undefined) return;
    const key = `${m.chat}\n${m.id}`;
    this.answers.delete(key);
    this.answers.set(key, a);
    if (this.answers.size > KEPT_ANSWERS)
      this.answers.delete(this.answers.keys().next().value as string);
  }
}
