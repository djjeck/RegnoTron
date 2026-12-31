import { describe, expect, it } from 'vitest';
import {
  amended,
  type Creation,
  creationIdOf,
  type Creations,
  findCreation,
  labelOf,
  linkedAuthors,
  madeSince,
  ordered,
  SAME_WITHIN_MS,
  sameAs,
  withContent,
  withCreation,
  withCreationMedia,
  withSaved,
} from './creations.ts';

// Invented players, chats and creations; the bot's own words are the game's.
const AT = '2026-11-06T12:00:00.000Z';
const later = (ms: number): string => new Date(Date.parse(AT) + ms).toISOString();
const made = (o: Partial<Creation> = {}): Creation => ({
  kind: 'item',
  name: 'La lampada blu 💡',
  code: 'B2',
  text: null,
  at: AT,
  chat: '-1001000000001',
  message: '50',
  source: 'live',
  author: { player: { id: '1001' }, via: 'seen' },
  history: [],
  ...o,
});
const one = (c: Creation): Creations => withCreation({}, c);

describe('what an item made usable holds', () => {
  const content = (message: string, o: object = {}) => ({ chat: 'g', message, media: null, ...o });
  const kept = { state: 'kept', id: 'sha256:00', mime: 'audio/mpeg', size: 3 } as const;
  const usable = (o: Partial<Creation> = {}) => made({ kind: 'utility', code: null, ...o });
  const [ID] = Object.keys(one(usable())) as [string];

  it('takes what another telling of the same message adds, its bytes kept', () => {
    const all = withSaved(one(usable({ content: content('5') })), ID, kept);
    const told = content('5', { kind: 'voice', text: 'Eccola' });
    expect(withCreation(all, usable({ content: told }))[ID]).toMatchObject({
      content: { message: '5', kind: 'audio', text: 'Eccola' },
      saved: kept,
    });
    // Another message's changes nothing: the first told is as sure.
    expect(withCreation(all, usable({ content: content('6') }))).toBe(all);
  });

  it('is one told surely over one that is not, wanted anew', () => {
    const unsure = one(usable({ content: content('5', { kind: 'text', unsure: true }) }));
    const sure = content('6', { kind: 'audio' });
    const now = { content: sure, saved: { state: 'wanted', id: null } };
    expect(withCreation(unsure, usable({ content: sure }))[ID]).toMatchObject(now);
    expect(withContent(unsure, ID, sure)[ID]).toMatchObject(now);
    expect(withContent(unsure, ID, content('7', { unsure: true }))).toBe(unsure);
    const words = content('8', { kind: 'text', text: 'Ciao.' });
    const wrong = one(usable({ content: content('5', { kind: 'audio', unsure: true }) }));
    const both = withCreation(withSaved(wrong, ID, kept), usable({ content: words }));
    expect(both[ID]).toMatchObject({ content: words });
    expect(both[ID]).not.toHaveProperty('saved');
  });

  it('is told of an item made usable alone, once', () => {
    expect(withContent(one(made()), ID, content('5'))[ID]).not.toHaveProperty('content');
    expect(withContent({}, ID, content('5'))).toEqual({});
    const all = withContent(one(usable()), ID, content('5'));
    expect(withContent(all, ID, content('6'))).toBe(all);
    expect(withSaved(one(usable()), ID, kept)[ID]).not.toHaveProperty('saved');
    const done = withSaved(all, ID, kept);
    expect(withSaved(done, ID, kept)).toBe(done);
  });
});

describe('a creation’s id', () => {
  it('is its outcome’s message, else its kind and what it is called, else when made', () => {
    expect(creationIdOf(made())).toBe('-1001000000001/50');
    expect(creationIdOf(made({ chat: null, message: null }))).toBe('item:La lampada blu 💡');
    const story = made({ kind: 'story', name: null, text: 'Un drago dorme.', message: null });
    expect(creationIdOf(story)).toBe('story:Un drago dorme.');
    expect(creationIdOf({ ...story, text: null })).toBe(`story:${AT}`);
    expect(labelOf(story)).toBe('Un drago dorme.');
  });
});

describe('the same creation told twice', () => {
  it('is one by its id: a JSON export’s, or the same outcome replayed', () => {
    const all = one(made());
    expect(withCreation(all, made())).toBe(all);
    const seeded = withCreation(
      all,
      made({ source: 'export', author: { player: { id: '1001' }, via: 'seen' } })
    );
    expect(Object.keys(seeded)).toEqual(['-1001000000001/50']);
    expect(seeded['-1001000000001/50']?.author).toEqual({ player: { id: '1001' }, via: 'seen' });
  });

  it('by its name within two minutes when its chat is named otherwise (an HTML export)', () => {
    const all = one(made());
    const html = made({ chat: 'Il Lobby', message: '7', at: later(-30_000), source: 'export' });
    const merged = withCreation(all, html);
    expect(Object.keys(merged)).toEqual(['-1001000000001/50']);
    // The earliest time is kept, and the message first known.
    expect(merged['-1001000000001/50']).toMatchObject({ at: later(-30_000), message: '50' });
    // Further apart: another copy of the same name.
    const far = made({ chat: 'Il Lobby', message: '8', at: later(SAME_WITHIN_MS + 1) });
    expect(Object.keys(withCreation(all, far))).toHaveLength(2);
  });

  it('takes from each telling what the other lacks', () => {
    const recipe = made({ kind: 'recipe', name: 'La zuppa' });
    const told = { ...recipe, gives: 'il brodo', what: null, place: 'B1', content: null };
    const id = '-1001000000001/50';
    expect(withCreation(one({ ...recipe, gives: null }), told)[id]).toMatchObject({
      gives: 'il brodo',
      place: 'B1',
    });
    expect(withCreation(one(told), { ...recipe, gives: 'altro' })[id]?.gives).toBe('il brodo');
  });

  it('never by a name a letter apart: names are matched exactly', () => {
    let all = one(made());
    all = withCreation(all, made({ name: 'La lampada blu', message: '51' }));
    all = withCreation(all, made({ name: 'La lampada rossa', message: '52' }));
    expect(Object.values(all).map((c) => c.name)).toEqual([
      'La lampada blu 💡',
      'La lampada blu',
      'La lampada rossa',
    ]);
  });

  it('a copy of the same name in the same chat is another creation; the earliest is the name’s', () => {
    let all = one(made({ kind: 'blueprint', message: '60', at: later(60_000) }));
    all = withCreation(all, made({ kind: 'blueprint', message: '61', at: later(30 * 60_000) }));
    expect(Object.keys(all)).toHaveLength(2);
    expect(findCreation(all, { kind: 'blueprint', name: 'La lampada blu 💡' })).toBe(
      '-1001000000001/60'
    );
    expect(ordered(all).map(([id]) => id)).toEqual(['-1001000000001/60', '-1001000000001/61']);
  });

  it('a message not known is the same within two minutes; the author with an id kept', () => {
    const all = one(
      made({ chat: null, message: null, author: { player: { username: 'bob' }, via: 'seen' } })
    );
    const told = withCreation(all, made({ at: later(10_000) }));
    expect(Object.keys(told)).toEqual(['-1001000000001/50']);
    expect(told['-1001000000001/50']?.author.player).toEqual({ id: '1001' });
  });
});

describe('a story’s picture', () => {
  it('replaces the entry of its message, but one not fetched, or the same', () => {
    const source = { chat: '-1001000000001', message: '50', via: 'creation' as const, at: AT };
    const unknown = { id: null, kind: 'unknown' as const, source };
    const image = { id: 'sha256:00', kind: 'image' as const, source };
    const id = '-1001000000001/50';
    const all = one(made({ kind: 'story', name: null, text: 'Un drago dorme.' }));
    const wanted = withCreationMedia(all, id, unknown);
    expect(wanted[id]?.media).toEqual([unknown]);
    const kept = withCreationMedia(wanted, id, image);
    expect(kept[id]?.media).toEqual([image]);
    expect(withCreationMedia(kept, id, image)).toBe(kept);
    expect(withCreationMedia(kept, id, unknown)).toBe(kept);
    expect(withCreationMedia(kept, 'altro', image)).toBe(kept);
  });
});

describe('an author amended', () => {
  it('keeps the author before in its history', () => {
    const all = one(made());
    const r = amended(all, { id: '-1001000000001/50' }, { id: '2002' }, later(1), 'proof');
    expect(r?.id).toBe('-1001000000001/50');
    expect(r?.creations['-1001000000001/50']).toMatchObject({
      author: { player: { id: '2002' }, via: 'amended' },
      history: [{ before: { player: { id: '1001' }, via: 'seen' }, at: later(1), reason: 'proof' }],
    });
    // By its kind and exact name too; by a name it does not have, none to amend.
    expect(
      amended(all, { kind: 'item', name: 'La lampada blu 💡' }, { id: '2' }, AT, 'x')?.id
    ).toBe('-1001000000001/50');
    expect(amended(all, { id: 'nope' }, { id: '2' }, AT, 'x')).toBeUndefined();
    expect(amended(all, {}, { id: '2' }, AT, 'x')).toBeUndefined();
  });

  it('adds a creation never seen, which a later telling fills in, its author kept', () => {
    const r = amended(
      {},
      { kind: 'story', text: 'Un drago dorme.' },
      { id: '2002' },
      later(5),
      'proof',
      AT
    );
    expect(r?.id).toBe('story:Un drago dorme.');
    expect(r?.creations[r.id]).toMatchObject({
      source: 'amended',
      at: AT,
      message: null,
      name: null,
    });
    // Seen later (a seed), at whatever time: the same, its message known, its author the amended one.
    const seen = made({
      kind: 'story',
      name: null,
      text: 'Un drago dorme.',
      at: later(3 * 24 * 3_600_000),
      source: 'export',
    });
    const all = withCreation(r?.creations ?? {}, seen);
    expect(Object.keys(all)).toEqual(['-1001000000001/50']);
    expect(all['-1001000000001/50']).toMatchObject({
      at: seen.at,
      author: { player: { id: '2002' }, via: 'amended' },
      source: 'amended',
    });
    // A seed or a replay after never overrides it.
    expect(withCreation(all, seen)['-1001000000001/50']?.author.player?.id).toBe('2002');
    // An item by its name; nothing to call it, none.
    expect(amended({}, { kind: 'item', name: 'Il sasso' }, { id: '2' }, AT, 'x')?.id).toBe(
      'item:Il sasso'
    );
    expect(amended({}, { kind: 'item' }, { id: '2' }, AT, 'x')).toBeUndefined();
  });

  it('an amended author wins over a telling, whichever comes first', () => {
    const amendedOne = made({ author: { player: { id: '2002' }, via: 'amended' } });
    const all = one(made());
    // A seed carrying an amended author is not one, but the rule is the merge's.
    expect(withCreation(all, amendedOne)['-1001000000001/50']?.author.player?.id).toBe('2002');
  });
});

describe('the season, and ids learned later', () => {
  it('keeps those made at or after its start', () => {
    const all = withCreation(one(made()), made({ message: '51', at: later(-86_400_000) }));
    expect(madeSince(all, null)).toBe(all);
    expect(Object.keys(madeSince(all, AT))).toEqual(['-1001000000001/50']);
    expect(madeSince(all, '2026-01-01T00:00:00.000Z')).toBe(all);
  });

  it('swaps an author known by username alone for their id, once linked, in their history too', () => {
    const all = one(made({ author: { player: { username: 'Bob' }, via: 'seen' } }));
    expect(linkedAuthors(all, '1001', 'bob')['-1001000000001/50']?.author).toEqual({
      player: { id: '1001' },
      via: 'seen',
    });
    expect(linkedAuthors(all, '1001', 'carol')).toBe(all);
    const amendedAway = amended(all, { id: '-1001000000001/50' }, { id: '2002' }, later(1), 'x');
    const linked = linkedAuthors(amendedAway?.creations ?? {}, '1001', 'BOB');
    expect(linked['-1001000000001/50']).toMatchObject({
      author: { player: { id: '2002' }, via: 'amended' },
      history: [{ before: { player: { id: '1001' }, via: 'seen' } }],
    });
  });

  it('keeps any name, `__proto__` included', () => {
    const all = one(made({ chat: null, message: null, name: '__proto__' }));
    expect(Object.keys(all)).toEqual(['item:__proto__']);
    expect(sameAs(all, made({ name: '__proto__', at: later(1_000) }))).toBe('item:__proto__');
  });
});
