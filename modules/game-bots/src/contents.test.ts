import { describe, expect, it } from 'vitest';
import { holdsFile, laterSaved, type Saved, savedAtFirst, withFile } from '#src/contents.ts';
import { type UtilityContent } from '#src/generators.ts';

const content = (c: Partial<UtilityContent> = {}): UtilityContent => ({
  chat: 'g',
  message: '5',
  media: null,
  ...c,
});
const wanted: Saved = { state: 'wanted', id: null, why: 'a flood wait' };
const kept: Saved = { state: 'kept', id: 'sha256:00', mime: 'video/mp2t', size: 3, name: 'p.ts' };
const none: Saved = { state: 'none', id: null };
const gone: Saved = { state: 'gone', id: null, why: 'no such message' };

describe('what is wanted of a content', () => {
  it('is every file, one of a kind not told too, but no text', () => {
    expect(holdsFile(null)).toBe(false);
    expect(holdsFile(undefined)).toBe(false);
    expect(holdsFile(content({ kind: 'text' }))).toBe(false);
    for (const kind of ['script', 'audio', 'voice', 'video', 'photo', 'other', undefined] as const)
      expect(savedAtFirst(content({ kind }))).toEqual({ saved: { state: 'wanted', id: null } });
    expect(savedAtFirst(content({ kind: 'text' }))).toEqual({});
  });
});

describe('what became of a content’s bytes', () => {
  it('is the latest told, but one kept is never undone, nor a final answer by a failure', () => {
    expect(laterSaved(undefined, wanted)).toBe(wanted);
    expect(laterSaved(wanted, gone)).toBe(gone);
    expect(laterSaved(none, wanted)).toBe(none);
    expect(laterSaved(gone, wanted)).toBe(gone);
    expect(laterSaved(gone, kept)).toBe(kept);
    for (const later of [wanted, none, gone]) expect(laterSaved(kept, later)).toBe(kept);
  });

  it('tells its content its kind and its file, where its message did not', () => {
    const file = { name: 'p.ts', mime: 'video/mp2t', size: 3 };
    expect(withFile(content(), kept)).toEqual(content({ kind: 'script', file }));
    expect(withFile(content({ kind: 'other', text: 'x' }), kept)).toMatchObject({
      kind: 'script',
      text: 'x',
    });
    // One told keeps its own; a photo has no file; nothing kept tells nothing.
    expect(withFile(content({ kind: 'voice' }), kept)).toMatchObject({ kind: 'voice', file });
    const told = content({ kind: 'audio', file: { ...file, name: 'a.mp3' } });
    expect(withFile(told, kept)).toBe(told);
    const photo = content({ kind: 'photo', media: 'photo' });
    expect(withFile(photo, kept)).toBe(photo);
    expect(withFile(content(), wanted)).toEqual(content());
    expect(withFile(content(), { state: 'kept', id: 'sha256:00' })).toMatchObject({
      kind: 'other',
      file: { name: '', mime: 'application/octet-stream', size: 0 },
    });
  });
});
