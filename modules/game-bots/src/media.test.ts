import { describe, expect, it } from 'vitest';
import { initialState, reduce } from '#src/loregame-state.ts';
import {
  imageSize,
  MEDIA_EVENT,
  type MediaEntry,
  mediaFileOf,
  mediaIdOf,
  profileShows,
  sightOf,
  wantsPicture,
  withMedia,
} from '#src/media.ts';
import {
  GENERATED_EVENT,
  PLAYER_TURN_EVENT,
  PROFILE_EVENT,
  TRAVEL_EVENT,
} from '#src/plugins/loregame.ts';

const T = Date.parse('2026-11-06T12:00:00Z');
const at = (min: number): string => new Date(T + min * 60_000).toISOString();
const image = (id: string, min: number, message = String(min)): MediaEntry => ({
  id,
  kind: 'image',
  mime: 'image/jpeg',
  source: { chat: '-1001', message, via: 'arrival', at: at(min) },
});
const none = (kind: 'other' | 'unknown', min: number): MediaEntry => ({
  id: null,
  kind,
  source: { chat: '-1001', message: String(min), via: 'v', at: at(min) },
});
const PLACE = { name: 'Il Bosco Inventato ⛅️', code: 'B1' };

describe('a picture’s id and file', () => {
  it('is the SHA-256 of its bytes, its file the same with no colon', () => {
    const id = mediaIdOf(new TextEncoder().encode('abc'));
    expect(id).toBe('sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(mediaFileOf(id)).toBe(`sha256-${id.slice(7)}`);
    expect(mediaFileOf('sha256:abc')).toBeUndefined();
    expect(mediaFileOf('../etc')).toBeUndefined();
  });
});

describe('an entity’s list of media', () => {
  it('wants a picture until it has one, or a message without a photo', () => {
    expect(wantsPicture([])).toBe(true);
    expect(wantsPicture([none('unknown', 1)])).toBe(true);
    expect(wantsPicture([none('other', 1)])).toBe(false);
    expect(wantsPicture([none('unknown', 1), image('a', 2)])).toBe(false);
  });

  it('keeps them in the order seen, a picture changed a new entry, the same one once', () => {
    let list = withMedia([], image('a', 10));
    list = withMedia(list, image('a', 20));
    expect(list.map((m) => m.id)).toEqual(['a']);
    list = withMedia(list, image('b', 30));
    // An older one (a seed's) before; the same as the next image: nothing.
    list = withMedia(list, image('c', 5));
    list = withMedia(list, image('b', 25));
    expect(list.map((m) => m.id)).toEqual(['c', 'a', 'b']);
    // A message already recorded.
    expect(withMedia(list, image('c', 5))).toEqual(list);
    expect(withMedia([none('unknown', 1)], none('unknown', 1))).toHaveLength(1);
    expect(withMedia([none('unknown', 1)], none('other', 2))).toHaveLength(2);
  });
});

describe('a sight', () => {
  const ev = (type: string, fields: Record<string, unknown>) => ({ type, t: T, ...fields });

  it('is an arrival, a /v or a season’s creation card, with the message', () => {
    expect(
      sightOf(ev(TRAVEL_EVENT, { chat: 'g', kind: 'arrived', place: PLACE, answer: '7' }))
    ).toEqual({
      entity: 'place',
      key: 'B1',
      name: PLACE.name,
      chat: 'g',
      message: '7',
      via: 'arrival',
      at: at(0),
    });
    expect(
      sightOf(ev(TRAVEL_EVENT, { chat: 'g', kind: 'here', place: PLACE, answer: '8' }))
    ).toMatchObject({ via: 'v', message: '8' });
    expect(
      sightOf(
        ev(GENERATED_EVENT, { chat: 'g', kind: 'season', name: 'La Cima', code: 'B9', answer: '9' })
      )
    ).toMatchObject({ key: 'B9', name: 'La Cima', via: 'creation' });
  });

  it('is none for a refusal, an answer not known, another generator, another event', () => {
    expect(
      sightOf(ev(TRAVEL_EVENT, { chat: 'g', kind: 'refused', place: PLACE, answer: '7' }))
    ).toBeUndefined();
    expect(
      sightOf(ev(TRAVEL_EVENT, { chat: 'g', kind: 'arrived', place: PLACE, answer: null }))
    ).toBeUndefined();
    expect(sightOf(ev(TRAVEL_EVENT, { chat: 'g', kind: 'arrived' }))).toBeUndefined();
    expect(
      sightOf(ev(GENERATED_EVENT, { chat: 'g', kind: 'item', name: 'x', code: 'B1', answer: '9' }))
    ).toBeUndefined();
    expect(
      sightOf(
        ev(GENERATED_EVENT, { chat: 'g', kind: 'season', name: null, code: null, answer: '9' })
      )
    ).toBeUndefined();
    expect(sightOf(ev(GENERATED_EVENT, { chat: 'g' }))).toBeUndefined();
    expect(sightOf(ev('loregame.turn', {}))).toBeUndefined();
  });

  it('is a guardian made, by its confirmation, and one a turn fought (#31)', () => {
    const made = { chat: 'g', kind: 'guardian', name: 'Gino 🐸', code: 'L3', answer: '9' };
    expect(sightOf(ev(GENERATED_EVENT, { ...made, confirmation: '8' }))).toEqual({
      entity: 'guardian',
      key: 'Gino 🐸',
      name: 'Gino 🐸',
      chat: 'g',
      message: '8',
      via: 'confirmation',
      at: at(0),
    });
    // Its outcome is no picture of it known; nor one made with no confirmation known.
    expect(sightOf(ev(GENERATED_EVENT, made))).toBeUndefined();
    expect(
      sightOf(ev(GENERATED_EVENT, { ...made, name: null, confirmation: '8' }))
    ).toBeUndefined();
    const fight = { enemy: { name: 'Gino 🐸', level: 4 }, result: 'lost' };
    const turn = { chat: 'g', outcome: { kind: 'nothing', fight }, message: '6', answer: '7' };
    expect(sightOf(ev(PLAYER_TURN_EVENT, turn))).toEqual({
      entity: 'guardian',
      key: 'Gino 🐸',
      name: 'Gino 🐸',
      chat: 'g',
      message: '7',
      via: 'turn',
      at: at(0),
    });
    // A turn with no fight shows its story, which is not kept; an answer not known, nothing.
    expect(sightOf(ev(PLAYER_TURN_EVENT, { ...turn, outcome: { kind: 'gain' } }))).toBeUndefined();
    expect(sightOf(ev(PLAYER_TURN_EVENT, { ...turn, answer: null }))).toBeUndefined();
  });

  it('is a player’s profile picture, a profile that carries media (#31)', () => {
    const profile = { chat: 'g', player: { id: '2000' }, message: '5', media: 'photo' };
    expect(sightOf(ev(PROFILE_EVENT, profile))).toEqual({
      entity: 'player',
      key: '2000',
      name: '2000',
      chat: 'g',
      message: '5',
      via: 'profile',
      at: at(0),
    });
    expect(sightOf(ev(PROFILE_EVENT, { ...profile, player: { username: 'bob' } }))).toMatchObject({
      key: 'bob',
    });
    // Without media, with none told (before 0.69.0, an export's), or no message id: nothing.
    expect(sightOf(ev(PROFILE_EVENT, { ...profile, media: null }))).toBeUndefined();
    expect(sightOf(ev(PROFILE_EVENT, { ...profile, media: undefined }))).toBeUndefined();
    expect(sightOf(ev(PROFILE_EVENT, { ...profile, message: null }))).toBeUndefined();
    expect(sightOf(ev(PROFILE_EVENT, { ...profile, player: 'bob' }))).toBeUndefined();
    expect(profileShows(ev(PROFILE_EVENT, profile))).toBe(true);
    expect(profileShows(ev(PROFILE_EVENT, { ...profile, media: null }))).toBe(false);
    expect(profileShows(ev(PROFILE_EVENT, { chat: 'g' }))).toBeUndefined();
  });
});

describe('the reducer of a picture', () => {
  it('adds it to its place, known by its name from then on; a bad one changes nothing', () => {
    const s = initialState();
    const media = image('sha256:aa', 0);
    const next = reduce(s, {
      type: MEDIA_EVENT,
      t: T,
      entity: 'place',
      key: 'B1',
      ...PLACE,
      media,
    });
    expect(next.places['B1']).toMatchObject({ name: PLACE.name, level: null, media: [media] });
    expect(
      reduce(next, { type: MEDIA_EVENT, t: T, entity: 'place', key: 'B1', ...PLACE, media })
    ).toBe(next);
    expect(reduce(s, { type: MEDIA_EVENT, t: T, entity: 'story' })).toBe(s);
  });

  it('adds a guardian’s to its guardian, by its name (#31)', () => {
    const s = initialState();
    const media = { ...image('sha256:bb', 0), source: { ...image('x', 0).source, via: 'turn' } };
    const event = { type: MEDIA_EVENT, t: T, entity: 'guardian', key: 'Gino 🐸', name: 'Gino 🐸' };
    const next = reduce(s, { ...event, media });
    expect(next.bestiary['Gino 🐸']).toMatchObject({ level: null, media: [media] });
    expect(next.places).toBe(s.places);
    expect(reduce(next, { ...event, media })).toBe(next);
  });

  it('adds a player’s profile picture to the player kept, by their key, the owner’s too (#31)', () => {
    const profile = (player: Record<string, string>, owner: boolean, media: string | null) => ({
      type: PROFILE_EVENT,
      t: T,
      chat: 'g',
      player,
      owner,
      company: null,
      level: 3,
      xp: 233,
      progress: null,
      alignment: 'Bene',
      episode: 10,
      recipes: null,
      coins: 50,
      obsession: null,
      equipment: { armour: null, amulet: null, weapon: null },
      skills: {},
      effects: [],
      titles: [],
      location: null,
      unread: [],
      message: '5',
      media,
    });
    let s = reduce(initialState(), profile({ username: 'Bob' }, false, 'photo'));
    s = reduce(s, profile({ id: '1000' }, true, null));
    const media = {
      ...image('sha256:cc', 0, '5'),
      source: { ...image('x', 0, '5').source, via: 'profile' },
    };
    const event = { type: MEDIA_EVENT, t: T, entity: 'player', media };
    // By their username in any case.
    const next = reduce(s, { ...event, key: 'bob', name: 'bob' });
    expect(next.players['Bob']?.picture).toMatchObject({ current: media, media: [media] });
    expect(reduce(next, { ...event, key: 'bob', name: 'bob' })).toBe(next);
    // The owner's, by their id; a player not kept, nothing.
    expect(
      reduce(s, { ...event, key: '1000', name: '1000' }).players['1000']?.picture
    ).toMatchObject({ shown: false, media: [media] });
    expect(reduce(s, { ...event, key: 'carol', name: 'carol' })).toBe(s);
  });
});

describe('an image’s size', () => {
  it('is read from a JPEG’s frame or a PNG’s header', () => {
    // A JPEG with an APP0 segment before its frame.
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x01, 0x00,
      0x02, 0x00, 0x03,
    ]);
    expect(imageSize(jpeg)).toEqual({ width: 512, height: 256 });
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.set([0, 0, 1, 0, 0, 0, 0, 200], 16);
    expect(imageSize(png)).toEqual({ width: 256, height: 200 });
    expect(imageSize(png.subarray(0, 10))).toBeUndefined();
    expect(imageSize(Uint8Array.from([0x47, 0x49, 0x46]))).toBeUndefined();
    // A JPEG cut short, or not a marker where one should be.
    expect(imageSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBeUndefined();
    expect(
      imageSize(Uint8Array.from([0xff, 0xd8, 0x00, 0xe0, 0, 4, 0, 0, 0, 0, 0, 0]))
    ).toBeUndefined();
  });
});
