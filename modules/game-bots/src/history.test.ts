import { describe, expect, it } from 'vitest';
import { type History, keptAcross, mergeHistory } from '#src/history.ts';

const GROUP = '-1001';
const DM = '@LoreGameBot';
const DAY = 86_400_000;

const history = (events: History['events']): History => ({
  format: 1,
  version: '0.60.0',
  made: '2026-11-06T00:00:00.000Z',
  since: null,
  chats: { [GROUP]: { from: 10 * DAY, until: 20 * DAY } },
  events,
});
const logged = (type: string, t: number, chat?: string) => ({
  entry: { type, t, ...(chat === undefined ? {} : { chat }) },
  at: { day: 'd', end: t },
});
const label = (e: { entry: { type: string; t: number }; at: unknown }): string =>
  `${e.entry.type}@${e.entry.t / DAY}${e.at === undefined ? ' (history)' : ''}`;

describe('a history merged with the log', () => {
  it('takes an exported chat from the export within its span, the log outside it', () => {
    const h = history([
      { type: 'loregame.turn', t: 12 * DAY, chat: GROUP },
      { type: 'loregame.turn', t: 15 * DAY, chat: GROUP },
    ]);
    const log = [
      logged('loregame.turn', 5 * DAY, GROUP),
      // The same message, heard live: the export's counts.
      logged('loregame.turn', 15 * DAY, GROUP),
      logged('loregame.turn', 25 * DAY, GROUP),
      // A chat no export holds: the log's.
      logged('loregame.turn', 14 * DAY, DM),
    ];
    expect(mergeHistory(h, log).map(label)).toEqual([
      'loregame.turn@5',
      'loregame.turn@12 (history)',
      'loregame.turn@14',
      'loregame.turn@15 (history)',
      'loregame.turn@25',
    ]);
  });

  it('takes a fact both read once from the history, with the live account’s people', () => {
    const turn = (o: Record<string, unknown>) => ({
      type: 'loregame.playerTurn',
      t: 12 * DAY,
      chat: GROUP,
      answer: '9',
      outcome: 'read today',
      ...o,
    });
    const h = history([
      // The log named its player by id: the history's reading, the log's player.
      turn({ player: { id: '2999' } }),
      // Unpaired live: the history's, its own player.
      turn({ answer: '10', player: { id: '3000' } }),
      // A message the log holds none of (the instance down): the history's.
      turn({ answer: '11', player: { username: 'erin' } }),
      // The log names them by username alone: the history's id kept.
      turn({ answer: '12', player: { id: '6000' } }),
    ]);
    const at = (end: number) => ({ day: 'd', end });
    const log = [
      { entry: turn({ player: { id: '2000' }, outcome: 'old' }), at: at(1) },
      { entry: turn({ answer: '10', player: null, outcome: 'unpaired' }), at: at(2) },
      { entry: turn({ answer: '12', player: { username: 'frank' } }), at: at(3) },
    ];
    expect(mergeHistory(h, log)).toEqual([
      { entry: turn({ player: { id: '2000' } }), at: undefined },
      { entry: turn({ answer: '10', player: { id: '3000' } }), at: undefined },
      { entry: turn({ answer: '11', player: { username: 'erin' } }), at: undefined },
      { entry: turn({ answer: '12', player: { id: '6000' } }), at: undefined },
    ]);
  });

  it('takes a profile’s media from the log, which an export does not tell (#31)', () => {
    const profile = (o: Record<string, unknown>) => ({
      type: 'loregame.profile',
      t: 12 * DAY,
      chat: GROUP,
      player: { id: '2000' },
      message: '9',
      ...o,
    });
    const h = history([
      profile({}),
      profile({ message: '10' }),
      // One the export somehow tells: its own.
      profile({ message: '11', media: null }),
    ]);
    const at = (end: number) => ({ day: 'd', end });
    const log = [
      { entry: profile({ media: 'photo' }), at: at(1) },
      // Logged before 0.69.0: no media told either.
      { entry: profile({ message: '10' }), at: at(2) },
      { entry: profile({ message: '11', media: 'photo' }), at: at(3) },
    ];
    expect(mergeHistory(h, log).map((e) => e.entry)).toEqual([
      profile({ media: 'photo' }),
      profile({ message: '10' }),
      profile({ message: '11', media: null }),
    ]);
  });

  it('keeps each edit of a message the log saw, as the log has it', () => {
    const page = (t: number, page: number, o: Record<string, unknown> = {}) => ({
      type: 'loregame.inventory',
      t,
      chat: DM,
      message: '77',
      page,
      ...o,
    });
    const h: History = {
      ...history([page(12 * DAY, 3, { player: { id: '1000' } })]),
      chats: { [DM]: { from: 10 * DAY, until: 20 * DAY } },
    };
    const log = [1, 2, 3].map((p) => ({
      entry: page(12 * DAY + p, p, { player: { username: 'Alice' } }),
      at: { day: 'd', end: p },
    }));
    expect(mergeHistory(h, log).map((e) => e.entry)).toEqual(log.map((e) => e.entry));
  });

  it('keeps the log’s reading of an ingredient picker, its buttons’ items, read once or more', () => {
    const picker = (message: string, ...names: string[]) => ({
      type: 'loregame.ingredients',
      t: 12 * DAY,
      chat: GROUP,
      message,
      items: names.map((item) => ({ item, rarity: '', tags: null })),
    });
    const h = history([picker('9', 'una pigna'), picker('10', 'un vaso')]);
    const log = [{ entry: picker('9', 'una pigna', 'un sasso'), at: { day: 'd', end: 1 } }];
    expect(mergeHistory(h, log).map((e) => e.entry)).toEqual([
      // One the log holds none of: the history's.
      picker('10', 'un vaso'),
      picker('9', 'una pigna', 'un sasso'),
    ]);
  });

  it('takes an event of no chat from the history before the log’s first, the log’s after', () => {
    const h = history([
      { type: 'loregame.health', t: 2 * DAY },
      { type: 'loregame.health', t: 8 * DAY },
      // A chat the history holds no span of: as one of no chat.
      { type: 'loregame.turn', t: 3 * DAY, chat: DM },
    ]);
    const log = [logged('loregame.health', 6 * DAY), logged('loregame.health', 8 * DAY)];
    expect(mergeHistory(h, log).map(label)).toEqual([
      'loregame.health@2 (history)',
      'loregame.turn@3 (history)',
      'loregame.health@6',
      'loregame.health@8',
    ]);
    // An empty log: the whole history.
    expect(mergeHistory(h, [])).toHaveLength(3);
  });

  it('keeps the types asked alone, the history’s first at the same time', () => {
    const h = history([
      { type: 'loregame.turn', t: 30 * DAY },
      { type: 'loregame.other', t: 1 * DAY },
    ]);
    const log = [logged('loregame.turn', 30 * DAY, DM)];
    // The log starts at day 30: the history's turn of no chat at day 30 is not before it.
    expect(mergeHistory(h, log, ['loregame.turn']).map(label)).toEqual(['loregame.turn@30']);
    const early = history([{ type: 'loregame.turn', t: 30 * DAY, chat: GROUP }]);
    early.chats[GROUP] = { from: 0, until: 40 * DAY };
    expect(mergeHistory(early, [logged('loregame.turn', 30 * DAY, DM)]).map(label)).toEqual([
      'loregame.turn@30 (history)',
      'loregame.turn@30',
    ]);
  });
});

describe('what a rebuild keeps of the state before it', () => {
  const VIA = 'creation';
  const TYPES = {
    media: 'loregame.media',
    amend: 'loregame.amendCreation',
    saved: 'loregame.saved',
  };
  const source = { chat: GROUP, message: '5', via: VIA, at: '2026-10-01T10:00:00.000Z' };

  it('gives what the items made usable hold, and what became of its bytes', () => {
    const saved = { state: 'kept', id: 'sha256:00', mime: 'audio/mpeg', size: 9 };
    const usable = {
      kind: 'utility',
      name: 'una pigna',
      text: null,
      at: source.at,
      author: { player: { id: '1' }, via: 'seen' },
      history: [],
    };
    const audio = { chat: GROUP, message: '4', media: null, kind: 'audio' };
    const words = { chat: GROUP, message: '5', media: null, kind: 'text', text: 'Ciao.' };
    const was = {
      creations: {
        [`${GROUP}/5`]: { ...usable, content: audio, saved },
        [`${GROUP}/6`]: { ...usable, content: words },
        [`${GROUP}/7`]: { ...usable, content: null },
      },
    };
    expect(keptAcross(was, TYPES).events).toEqual([
      { type: 'loregame.saved', t: 0, creation: `${GROUP}/5`, content: audio, saved },
      { type: 'loregame.saved', t: 0, creation: `${GROUP}/6`, content: words },
    ]);
  });

  it('gives the stories’ pictures, by their creation’s id', () => {
    const media = [{ id: null, kind: 'unknown', source }];
    const story = {
      kind: 'story',
      name: null,
      text: 'Un drago dorme.',
      at: source.at,
      author: { player: { id: '1' }, via: 'seen' },
      history: [],
    };
    const was = { creations: { [`${GROUP}/5`]: { ...story, media }, [`${GROUP}/6`]: story } };
    expect(keptAcross(was, TYPES)).toMatchObject({
      pictures: 1,
      amended: 0,
      events: [{ type: 'loregame.media', entity: 'story', key: `${GROUP}/5`, media: media[0] }],
    });
  });

  it('gives the places’ pictures, and each amendment in order, by label', () => {
    const was = {
      places: {
        B4: {
          name: 'La torre',
          media: [
            { id: null, kind: 'unknown', source },
            { id: null, kind: 'other', source: { ...source, at: 'not a time' } },
            { not: 'an entry' },
          ],
        },
        B5: { name: null, media: [{ id: null, kind: 'unknown', source }] },
      },
      // A guardian's (#31), by its name; an entry it cannot read, left out.
      bestiary: { 'Gino 🐸': { media: [{ id: null, kind: 'unknown', source }, { kind: 'x' }] } },
      creations: {
        a: {
          kind: 'item',
          name: 'Il faro',
          text: null,
          at: '2026-10-02T00:00:00.000Z',
          author: { player: { id: '3000' }, via: 'amended' },
          history: [
            { before: { player: { id: '1' } }, at: '2026-10-03T00:00:00.000Z', reason: 'r1' },
            { before: { player: { id: '2000' } }, at: '2026-10-04T00:00:00.000Z', reason: 'r2' },
          ],
        },
        b: {
          kind: 'story',
          name: null,
          text: 'Un drago dorme.',
          at: '2026-10-02T00:00:00.000Z',
          author: { player: { id: '3000' }, via: 'amended' },
          history: [{ before: { player: null }, at: 'x', reason: 'r' }],
        },
        c: {
          kind: 'guardian',
          name: null,
          text: null,
          at: '2026-10-02T00:00:00.000Z',
          author: { player: { id: '5000' }, via: 'amended' },
          history: [
            { before: { player: { id: '1' } }, at: 'x', reason: 'r' },
            { before: { player: null }, at: 'x', reason: 'r3' },
          ],
        },
        // Added by an amendment, never seen: added again, by its first author.
        e: {
          kind: 'guardian',
          name: 'Gino',
          text: null,
          at: '2026-10-01T00:00:00.000Z',
          source: 'amended',
          author: { player: { id: '2000' }, via: 'amended' },
          history: [],
        },
        // Never amended: the rebuild gives it.
        d: {
          kind: 'item',
          name: 'Il sasso',
          text: null,
          at: '2026-10-02T00:00:00.000Z',
          author: { player: { id: '1' }, via: 'seen' },
          history: [],
        },
      },
    };
    const kept = keptAcross(was, TYPES);
    expect(kept.pictures).toBe(4);
    expect(kept.amended).toBe(4);
    expect(kept.events).toEqual([
      {
        type: 'loregame.media',
        t: Date.parse(source.at),
        entity: 'place',
        key: 'B4',
        name: 'La torre',
        media: { id: null, kind: 'unknown', source },
      },
      expect.objectContaining({ key: 'B4', t: 0 }),
      // A place of no name: by its code.
      expect.objectContaining({ key: 'B5', name: 'B5' }),
      expect.objectContaining({ entity: 'guardian', key: 'Gino 🐸', name: 'Gino 🐸' }),
      {
        type: 'loregame.amendCreation',
        t: Date.parse('2026-10-03T00:00:00.000Z'),
        kind: 'item',
        name: 'Il faro',
        player: { id: '2000' },
        reason: 'r1',
        made: '2026-10-02T00:00:00.000Z',
      },
      expect.objectContaining({
        name: 'Il faro',
        player: { id: '3000' },
        reason: 'r2',
      }),
      // A story by its text; a time that is none, 0.
      expect.objectContaining({
        kind: 'story',
        text: 'Un drago dorme.',
        player: { id: '3000' },
        t: 0,
      }),
      // With no label, by its id; a step to an author of no id, left out.
      expect.objectContaining({ id: 'c', player: { id: '5000' }, reason: 'r3' }),
      {
        type: 'loregame.amendCreation',
        t: Date.parse('2026-10-01T00:00:00.000Z'),
        kind: 'guardian',
        name: 'Gino',
        player: { id: '2000' },
        reason: 'added by an amendment; kept across a rebuild',
        made: '2026-10-01T00:00:00.000Z',
      },
    ]);
  });

  it('gives the players’ profile pictures (#31), by their key', () => {
    const profile = { ...source, via: 'profile' };
    const entry = { id: 'sha256:' + 'a'.repeat(64), kind: 'image', source: profile };
    const was = {
      players: {
        '2000': { picture: { seen: profile.at, shown: true, media: [entry] } },
        // None seen, or kept before 0.69.0: nothing.
        bob: { picture: null },
        carol: {},
      },
    };
    const kept = keptAcross(was, TYPES);
    expect(kept.pictures).toBe(1);
    expect(kept.events).toEqual([
      {
        type: 'loregame.media',
        t: Date.parse(profile.at),
        entity: 'player',
        key: '2000',
        name: '2000',
        media: entry,
      },
    ]);
  });

  it('gives the items’ pictures (#33), by their name, with who; one it cannot read, none', () => {
    const use = { ...source, via: 'use' };
    const entry = { id: 'sha256:' + 'b'.repeat(64), kind: 'image', source: use };
    const was = {
      item_pictures: {
        'una pigna': {
          pictures: [
            { player: { id: '2000' }, media: entry },
            { player: { id: '2000', username: 'bob' }, media: entry },
          ],
        },
      },
    };
    const kept = keptAcross(was, TYPES);
    expect(kept.pictures).toBe(1);
    expect(kept.events).toEqual([
      {
        type: 'loregame.media',
        t: Date.parse(use.at),
        entity: 'item',
        key: 'una pigna',
        name: 'una pigna',
        media: entry,
        player: { id: '2000' },
        owner: false,
      },
    ]);
  });

  it('gives a use’s link preview URL with its picture (#36)', () => {
    const entry = {
      id: 'sha256:' + 'c'.repeat(64),
      kind: 'image',
      source: { ...source, via: 'use' },
    };
    const url = 'https://example.net/pigna.jpg';
    const pictures = [
      { player: null, media: entry, url },
      { player: null, media: { ...entry, id: 'sha256:' + 'd'.repeat(64) }, url: null },
      { player: null, media: { ...entry, id: 'sha256:' + 'e'.repeat(64) }, url: 7 },
    ];
    const kept = keptAcross({ item_pictures: { 'una pigna': { pictures } } }, TYPES);
    expect(kept.events.map((e) => e['url'])).toEqual([url, null, undefined]);
    expect(kept.events[2]).not.toHaveProperty('url');
  });

  it('gives nothing of a state it cannot read, or of none', () => {
    expect(keptAcross(undefined, TYPES)).toEqual({ events: [], pictures: 0, amended: 0 });
    expect(keptAcross({ places: 'no' }, TYPES).events).toEqual([]);
    expect(keptAcross({}, TYPES).events).toEqual([]);
  });
});
