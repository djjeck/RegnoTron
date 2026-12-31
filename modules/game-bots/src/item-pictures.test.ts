import { describe, expect, it } from 'vitest';
import {
  itemAskOf,
  itemMediaOf,
  type ItemPicture,
  itemPicturesOf,
  linkedItemPictures,
  unfetchableText,
  unmatchedText,
  usableMatches,
  usesWanted,
  withItemPicture,
  withUse,
} from './item-pictures.ts';

// Invented items and players (#33).
const T0 = Date.parse('2026-12-08T12:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
const usable = { tags: ['usabile'] };
const CATALOGUE = {
  'un pesce rosso': usable,
  'un pesce rosso grande': usable,
  'una pigna parlante': usable,
  'un pesce lesso': { tags: [] },
  'una Lanterna': usable,
};

/** A picture of `message` in the group, seen `via`, at `t`, by `player`. */
const picture = (
  message: string,
  t: number,
  via: 'use' | 'utility' = 'use',
  player: ItemPicture['player'] = { id: '2000' },
  id = `sha256:${message.padStart(64, '0')}`
): ItemPicture => ({
  player,
  media: {
    id,
    kind: 'image',
    mime: 'image/jpeg',
    source: { chat: '-1001', message, via, at: iso(t) },
  },
});

describe('which item a /usa names', () => {
  it('is the one usable item whose name is the text, else holds it, in any case', () => {
    // Its name exactly, before the longer ones that hold it.
    expect(usableMatches('un pesce rosso', CATALOGUE)).toEqual(['un pesce rosso']);
    expect(usableMatches('  UN  Pesce Rosso ', CATALOGUE)).toEqual(['un pesce rosso']);
    // Part of a name: the one that holds it.
    expect(usableMatches('pigna', CATALOGUE)).toEqual(['una pigna parlante']);
    expect(usableMatches('lanterna', CATALOGUE)).toEqual(['una Lanterna']);
    // Several: each, in name order; an item not usable is none.
    expect(usableMatches('pesce', CATALOGUE)).toEqual(['un pesce rosso', 'un pesce rosso grande']);
    expect(usableMatches('lesso', CATALOGUE)).toEqual([]);
    expect(usableMatches('', CATALOGUE)).toEqual([]);
  });

  it('matches by words, as the game does, and tells several apart from none (#39)', () => {
    const GEM = 'la Gemma Seminale Rossa 🟥';
    const fragment = (n: string) => `il ${n} frammento della Gemma Seminale Rossa 🔴`;
    const alone = { [GEM]: usable, 'una gemma blu': usable, 'una rosa rossa': usable };
    // Every word, in any order, not the whole text: the gem alone among unrelated items.
    expect(usableMatches('gemma rossa', alone)).toEqual([GEM]);
    expect(usableMatches('Rossa  gemma', alone)).toEqual([GEM]);
    // A single emoji: the item holding it.
    expect(usableMatches('🟥', alone)).toEqual([GEM]);
    // With its fragments: several, none kept; the notice names them.
    const fragments = {
      ...alone,
      [fragment('primo')]: usable,
      [fragment('secondo')]: usable,
      [fragment('terzo')]: usable,
    };
    const several = usableMatches('gemma rossa', fragments);
    expect(several).toEqual([fragment('primo'), fragment('secondo'), fragment('terzo'), GEM]);
    expect(
      itemAskOf(
        {
          type: 'loregame.usePicture',
          t: T0,
          chat: '-1001',
          player: { id: '2000' },
          owner: false,
          typed: 'gemma rossa',
          command: '10',
          answer: '11',
          media: 'photo',
        },
        () => fragments
      )
    ).toEqual({
      notice: `A /usa of "gemma rossa" matched several usable items (${several.join(', ')}): its picture was not kept.`,
    });
    // Its exact name wins over the fragments that hold its words.
    expect(usableMatches('la gemma seminale rossa 🟥', fragments)).toEqual([GEM]);
    // A word no name holds: none.
    expect(usableMatches('gemma verde', fragments)).toEqual([]);
  });
});

describe('what an event asks for an item’s picture', () => {
  const use = (typed: string, media: string, over: object = {}) => ({
    type: 'loregame.usePicture',
    t: T0,
    chat: '-1001',
    player: { id: '2000' },
    owner: false,
    typed,
    command: '10',
    answer: '11',
    media,
    ...over,
  });
  const catalogue = () => CATALOGUE;

  it('fetches a use’s photo of the one item it names; tells one it names no one of', () => {
    expect(itemAskOf(use('pigna', 'photo'), catalogue)).toEqual({
      sight: {
        entity: 'item',
        key: 'una pigna parlante',
        name: 'una pigna parlante',
        chat: '-1001',
        message: '11',
        via: 'use',
        at: iso(T0),
        by: { player: { id: '2000' }, owner: false },
      },
    });
    expect(itemAskOf(use('pesce', 'photo'), catalogue)).toEqual({
      notice: unmatchedText('pesce', ['un pesce rosso', 'un pesce rosso grande']),
    });
    expect(itemAskOf(use('sasso', 'photo'), catalogue)).toEqual({
      notice: 'A /usa of "sasso" matched no item known to be usable: its picture was not kept.',
    });
    expect(unmatchedText('pesce', ['a', 'b'])).toBe(
      'A /usa of "pesce" matched several usable items (a, b): its picture was not kept.'
    );
  });

  it('tells a GIF or a picture sent as a file, which the account cannot fetch', () => {
    expect(itemAskOf(use('pigna', 'animation'), catalogue)).toMatchObject({
      sight: { key: 'una pigna parlante', message: '11', via: 'use' },
      notice: unfetchableText('una pigna parlante', 'use', 'animation'),
    });
    expect(unfetchableText('una pigna parlante', 'use', 'animation')).toBe(
      'The picture of una pigna parlante shown by a /usa is a GIF, which cannot be fetched: not kept.'
    );
    expect(unfetchableText('una pigna', 'utility', 'file')).toBe(
      'The picture of una pigna given at its creation is a picture sent as a file, which cannot be fetched: not kept.'
    );
    expect(unfetchableText('una pigna', 'use', 'photo')).toContain(
      'a photo the account found no picture in'
    );
  });

  it('fetches a creation’s content, a photo; a creation without a picture asks nothing', () => {
    const made = (content: unknown, kind = 'utility') => ({
      type: 'loregame.generated',
      t: T0,
      chat: '-1001',
      player: { username: 'bob' },
      owner: false,
      kind,
      name: 'una pigna',
      what: "l'immagine",
      content,
    });
    const never = () => {
      throw new Error('no catalogue for a creation');
    };
    expect(itemAskOf(made({ chat: '@LoreGameBot', message: '5', media: 'photo' }), never)).toEqual({
      sight: {
        entity: 'item',
        key: 'una pigna',
        name: 'una pigna',
        chat: '@LoreGameBot',
        message: '5',
        via: 'utility',
        at: iso(T0),
        by: { player: { username: 'bob' }, owner: false },
      },
    });
    // A GIF: no photo, and nothing to tell, since what the item holds is kept.
    const gif = itemAskOf(made({ chat: 'g', message: '5', media: 'animation' }), never);
    expect(gif).toMatchObject({ sight: { key: 'una pigna', via: 'utility' }, other: true });
    expect(gif).not.toHaveProperty('notice');
    for (const nothing of [
      made({ chat: 'g', message: '5', media: null }),
      made(null),
      made({ chat: 'g', message: '5', media: 'photo' }, 'item'),
      { type: 'loregame.used', t: T0 },
      use('pigna', 'audio'),
    ])
      expect(itemAskOf(nothing, catalogue)).toBeUndefined();
  });
});

describe('the items’ pictures', () => {
  it('keeps each in time order, an edit of a message replacing its picture', () => {
    const a = picture('11', T0);
    let s = withItemPicture({}, 'una pigna', a);
    expect(withItemPicture(s, 'una pigna', a)).toBe(s);
    const made = picture('5', T0 - 1000, 'utility', { username: 'bob' });
    s = withItemPicture(s, 'una pigna', made);
    expect(s['una pigna']?.pictures).toEqual([made, a]);
    // The answer edited: its latest version, in its place.
    const edited = picture('11', T0 + 5000, 'use', { id: '2000' }, `sha256:${'e'.repeat(64)}`);
    s = withItemPicture(s, 'una pigna', edited);
    expect(s['una pigna']?.pictures).toEqual([made, edited]);
    // A failed fetch of it after: nothing new; a failed fetch first, replaced once fetched.
    const failed = (m: string): ItemPicture => ({
      player: null,
      media: {
        id: null,
        kind: 'unknown',
        source: { chat: '-1001', message: m, via: 'use', at: iso(T0 + 9000) },
      },
    });
    expect(withItemPicture(s, 'una pigna', failed('11'))).toBe(s);
    const t = withItemPicture(s, 'una pigna', failed('12'));
    expect(t['una pigna']?.pictures).toHaveLength(3);
    const got = picture('12', T0 + 9000);
    expect(withItemPicture(t, 'una pigna', got)['una pigna']?.pictures).toEqual([
      made,
      edited,
      got,
    ]);
    // Named anything.
    s = withItemPicture(s, '__proto__', a);
    expect(Object.keys(s)).toEqual(['una pigna', '__proto__']);
    expect(itemMediaOf(s)).toEqual([made.media, edited.media, a.media]);
  });

  it('reads each item’s latest use’s and its creation’s, every one kept', () => {
    let s = withItemPicture({}, 'una pigna', picture('5', T0, 'utility', { username: 'bob' }));
    s = withItemPicture(s, 'una pigna', picture('11', T0 + 1000));
    s = withItemPicture(s, 'una pigna', picture('21', T0 + 2000, 'use', { id: '3000' }));
    s = withItemPicture(s, 'un sasso', picture('31', T0));
    // A later use whose picture is a GIF: kept, not the one read.
    s = withItemPicture(s, 'una pigna', {
      player: null,
      media: {
        id: null,
        kind: 'other',
        source: { chat: '-1001', message: '41', via: 'use', at: iso(T0 + 3000) },
      },
    });
    const [sasso, pigna] = itemPicturesOf(s);
    expect(pigna).toMatchObject({
      item: 'una pigna',
      use: { player: { id: '3000' }, at: iso(T0 + 2000), picture: { source: { message: '21' } } },
      creation: { player: { username: 'bob' }, at: iso(T0), picture: { source: { message: '5' } } },
    });
    expect(pigna?.pictures).toHaveLength(4);
    expect(sasso).toMatchObject({ item: 'un sasso', creation: null });
    expect(itemPicturesOf(s, { item: 'un sasso' })).toEqual([sasso]);
  });

  it('swaps a username for its id once known', () => {
    const s = withItemPicture({}, 'una pigna', picture('5', T0, 'utility', { username: 'Bob' }));
    const t = withItemPicture(s, 'un sasso', picture('6', T0));
    const linked = linkedItemPictures(t, '4000', 'bob');
    expect(linked['una pigna']?.pictures[0]?.player).toEqual({ id: '4000' });
    expect(linked['un sasso']).toBe(t['un sasso']);
    expect(linkedItemPictures(t, '4000', 'carol')).toBe(t);
  });
});

describe('a use, as the reducer keeps it', () => {
  const use = (typed: string, answer: string, media = 'photo', player: unknown = '2000') => ({
    type: 'loregame.usePicture',
    t: T0,
    chat: '-1001',
    player,
    owner: false,
    typed,
    command: '1',
    answer,
    media,
  });

  it('keeps the one item’s answer to fetch, or a GIF as such; one naming no one item, nothing', () => {
    let s = withUse({}, use('pigna', '11'), CATALOGUE);
    s = withUse(s, use('lanterna', '12', 'animation', ''), CATALOGUE);
    expect(withUse(s, use('pesce', '13'), CATALOGUE)).toBe(s);
    expect(withUse(s, { type: 'loregame.used', t: T0 }, CATALOGUE)).toBe(s);
    expect(withUse(s, { type: 'loregame.usePicture', t: T0 }, CATALOGUE)).toBe(s);
    expect(s['una pigna parlante']?.pictures).toEqual([
      {
        player: { id: '2000' },
        media: {
          id: null,
          kind: 'unknown',
          source: { chat: '-1001', message: '11', via: 'use', at: iso(T0) },
        },
      },
    ]);
    expect(s['una Lanterna']?.pictures).toMatchObject([{ player: null, media: { kind: 'other' } }]);
    // Fetched since: a use of the same answer again (an edit) leaves it.
    const fetched = withItemPicture(s, 'una pigna parlante', picture('11', T0));
    expect(withUse(fetched, use('pigna', '11'), CATALOGUE)).toBe(fetched);
    expect(usesWanted(s)).toEqual([
      { item: 'una pigna parlante', picture: s['una pigna parlante']?.pictures[0] },
    ]);
    expect(usesWanted(fetched)).toEqual([]);
  });
});

describe('a use shown through a link preview (#36)', () => {
  const URL_A = 'https://example.net/pigna-a.jpg';
  const URL_B = 'https://example.net/pigna-b.jpg';
  const preview = (answer: string, over: object = {}) => ({
    type: 'loregame.usePicture',
    t: T0,
    chat: '-1001',
    player: '2000',
    owner: false,
    typed: 'pigna',
    command: '1',
    answer,
    media: 'preview',
    url: URL_A,
    ...over,
  });

  it('is kept to fetch, its URL with it; one not built yet asked for later', () => {
    const s = withUse({}, preview('11'), CATALOGUE);
    expect(s['una pigna parlante']?.pictures).toEqual([
      {
        player: { id: '2000' },
        media: {
          id: null,
          kind: 'unknown',
          source: { chat: '-1001', message: '11', via: 'use', at: iso(T0) },
        },
        url: URL_A,
      },
    ]);
    expect(usesWanted(s)).toHaveLength(1);
    // Its URL not told: none, still a preview's.
    const none = withUse({}, preview('12', { url: undefined }), CATALOGUE);
    expect(none['una pigna parlante']?.pictures[0]?.url).toBeNull();
    expect(itemAskOf(preview('11'), () => CATALOGUE)).toEqual({
      sight: {
        entity: 'item',
        key: 'una pigna parlante',
        name: 'una pigna parlante',
        chat: '-1001',
        message: '11',
        via: 'use',
        at: iso(T0),
        by: { player: '2000', owner: false },
        url: URL_A,
      },
    });
    expect(itemAskOf(preview('11', { pending: true }), () => CATALOGUE)).toMatchObject({
      sight: { url: URL_A },
      later: true,
    });
    // Naming no one item: told, as a photo's.
    expect(itemAskOf(preview('11', { typed: 'sasso' }), () => CATALOGUE)).toEqual({
      notice: unmatchedText('sasso', []),
    });
  });

  it('answers each picture’s URL, none for a photo’s, so that two uses’ differ', () => {
    let s = withItemPicture({}, 'una pigna', picture('5', T0));
    s = withItemPicture(s, 'una pigna', { ...picture('11', T0 + 1000), url: URL_A });
    s = withItemPicture(s, 'una pigna', { ...picture('21', T0 + 2000), url: URL_B });
    const [pigna] = itemPicturesOf(s);
    expect(pigna?.use).toMatchObject({ url: URL_B, picture: { source: { message: '21' } } });
    expect(pigna?.pictures.map((p) => p.url)).toEqual([null, URL_A, URL_B]);
    // Its edit's own URL, in place of the one before.
    s = withItemPicture(s, 'una pigna', { ...picture('21', T0 + 2000), url: URL_A });
    expect(itemPicturesOf(s)[0]?.pictures.map((p) => p.url)).toEqual([null, URL_A, URL_A]);
  });
});
