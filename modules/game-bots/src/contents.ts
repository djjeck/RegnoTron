/**
 * The bytes of what the items made usable hold, as `loregame-state` keeps them (docs/game-bots.md
 * §6.9): a script, an audio, a voice note, a video, a GIF, a picture or any other file, in the state
 * node's files by their hash, as the pictures are (src/media.ts), each told in its creation
 * (`saved`) beside the message that held it (`content`). Pure: the entry, what is wanted, and how
 * it changes. The fetching is the plugin's (src/plugins/loregame-state.ts).
 *
 * - **Every kind is wanted** but a text alone, whose words are the content; one whose kind was not
 *   told is wanted too, its message saying what it is.
 * - **What is not kept says why** (`why`) and stays `wanted`, asked for again: a fetch that failed,
 *   or bytes the node's file space would not take. Two answers are final: its message found to hold
 *   nothing to fetch (`none`), and its message gone from the chat (`gone`).
 */
import { z } from 'zod';
import { contentKindOf, type UtilityContent } from '#src/generators.ts';

export const savedSchema = z.object({
  state: z
    .enum(['kept', 'wanted', 'none', 'gone'])
    .describe(
      'Kept; wanted, still to fetch; none, its message was found to hold nothing to fetch; gone, its message is no longer in the chat'
    ),
  id: z
    .string()
    .nullable()
    .describe('sha256:<hex> of its bytes, for `media({ id })`; none while not kept'),
  mime: z.string().optional().describe('Its media type'),
  size: z.number().optional().describe('In bytes'),
  name: z.string().optional().describe('Its file name, if it has one'),
  why: z.string().optional().describe('Why it is not kept'),
});
export type Saved = z.infer<typeof savedSchema>;

/** Whether `c` holds something to fetch: anything but a text alone. */
export const holdsFile = (c: UtilityContent | null | undefined): boolean =>
  c != null && c.kind !== 'text';

/** What a content just told is saved as: wanted, if it holds something to fetch. */
export const savedAtFirst = (c: UtilityContent | null | undefined): { saved?: Saved } =>
  holdsFile(c) ? { saved: { state: 'wanted', id: null } } : {};

/** `was` after `told`: one kept is never undone, nor a final answer by a fetch that failed. */
export const laterSaved = (was: Saved | undefined, told: Saved): Saved =>
  was !== undefined &&
  was.state !== 'wanted' &&
  (was.state === 'kept' ? told.state !== 'kept' : told.state === 'wanted')
    ? was
    : told;

/**
 * `c` with what its file, once kept, tells of it that its message did not (one heard before its kind
 * was told, or read from an export): its kind, and its file's name, type and size.
 */
export function withFile(c: UtilityContent, saved: Saved): UtilityContent {
  if (saved.state !== 'kept' || c.file != null || c.media === 'photo') return c;
  const { name = '', mime = 'application/octet-stream', size = 0 } = saved;
  const file = { name, mime, size };
  const kind =
    c.kind === undefined || c.kind === 'other'
      ? contentKindOf({ text: '', media: { kind: 'file' }, document: file })
      : c.kind;
  return { ...c, kind, file };
}
