import { type BusEvent, type Inbound } from '@megabottron1999/core';
import { historySchema } from '@regnotron/game-bots/history.ts';
import { describe, expect, it } from 'vitest';
import { optionOf } from './cli.ts';
import { historyOf, peopleOf, usernamesOfPeople, withChats, withRefs } from './history.ts';

import { replayLore } from '#tools/lore-check/run.ts';

// Invented players and chats; the ids are made up.
const T = Date.parse('2026-09-01T10:00:00Z');
const MIN = 60_000;
const msg = (id: string, chat: string, time: number, m: Partial<Inbound> = {}) =>
  ({
    account: 'telegram:alice',
    network: 'telegram',
    chat,
    id,
    senderUsername: 'alice',
    text: '',
    time,
    playback: false,
    ...m,
  }) as Inbound;
const HEADER = '🌟 Lore 🌟';

describe('a history from exports', () => {
  it('keeps every parser event from the latest reset, and each chat’s span (#28)', () => {
    const reset = (t: number) =>
      ({
        type: 'loregame.reset',
        t,
        instance: 'loregame',
        chat: 'Il Lobby',
        message: '9',
      }) as BusEvent;
    const events = [
      // An older reset, then the season's.
      reset(T - 10 * MIN),
      { type: 'loregame.turn', t: T - MIN, instance: 'loregame' },
      reset(T),
      { type: 'loregame.turn', t: T + MIN, instance: 'loregame', chat: '@LoreGameBot' },
      { type: 'loregame-state.changed', t: T + MIN },
    ] as BusEvent[];
    const inbounds = [
      msg('1', 'Il Lobby', T - 2 * MIN),
      msg('2', 'Il Lobby', T + 5 * MIN),
      msg('3', 'Il Lobby', T + 2 * MIN),
      msg('9', 'Il Lobby', T),
      msg('4', '@LoreGameBot', T + MIN),
    ];
    const h = historyOf(events, inbounds, { version: '0.60.0', made: 'now' });
    expect(historySchema.safeParse(h).success).toBe(true);
    expect(h).toEqual({
      format: 1,
      version: '0.60.0',
      made: 'now',
      since: new Date(T).toISOString(),
      chats: {
        'Il Lobby': { from: T, until: T + 5 * MIN },
        '@LoreGameBot': { from: T + MIN, until: T + MIN },
      },
      // The parser's alone, from the reset on, without the instance the replay ran it on.
      events: [
        { type: 'loregame.reset', t: T, chat: 'Il Lobby', message: '9' },
        { type: 'loregame.turn', t: T + MIN, chat: '@LoreGameBot' },
      ],
    });
    // No reset in the exports: no start, every one.
    const none = historyOf(
      events.filter((e) => e.type !== 'loregame.reset'),
      inbounds,
      { version: '0.60.0', made: 'now' }
    );
    expect(none.since).toBeNull();
    expect(none.events).toHaveLength(2);
    expect(none.chats['Il Lobby']).toEqual({ from: T - 2 * MIN, until: T + 5 * MIN });
  });

  it('leaves out a profile’s media, which an export’s message does not tell (#31)', () => {
    const profile = (o: Record<string, unknown> = {}) =>
      ({
        type: 'loregame.profile',
        t: T,
        chat: '@LoreGameBot',
        player: { username: 'alice' },
        message: '4',
        ...o,
      }) as BusEvent;
    const h = historyOf(
      [profile({ instance: 'loregame', media: null }), profile({ message: '5' })],
      [msg('4', '@LoreGameBot', T), msg('5', '@LoreGameBot', T)],
      { version: '0.69.0', made: 'now' }
    );
    expect(h.events).toEqual([profile(), profile({ message: '5' })]);
  });

  it('starts the season at a reset the replayed parser reads, not at the question before it', async () => {
    const lore = { senderUsername: 'LoreGameBot', chat: '-1001' };
    const inbounds = [
      msg('1', '@LoreGameBot', T, { own: true, text: '/lore' }),
      msg('2', '@LoreGameBot', T + 1000, {
        senderUsername: 'LoreGameBot',
        text: `${HEADER}\n\nHai ottenuto un sasso [B1]!`,
        replyTo: '1',
      }),
      msg('3', '-1001', T + MIN, {
        ...lore,
        text: 'Stai per resettare TUTTO... Sei proprio sicuro di voler procedere?',
      }),
      msg('4', '-1001', T + 2 * MIN, { ...lore, text: 'Reset completato!' }),
    ];
    const run = await replayLore(inbounds, { self: 'alice' });
    const h = historyOf(
      run.steps.map((s) => s.event),
      inbounds,
      { version: '0.64.0', made: 'now' }
    );
    expect(h.since).toBe(new Date(T + 2 * MIN).toISOString());
    expect(h.events.map((e) => e.type)).toEqual(['loregame.reset']);
  });

  it('is what the replayed parser publishes', async () => {
    const inbounds = [
      msg('1', '@LoreGameBot', T, { own: true, text: '/lore' }),
      msg('2', '@LoreGameBot', T + 1000, {
        senderUsername: 'LoreGameBot',
        text: `${HEADER}\n\nHai ottenuto un sasso [B1]!`,
        replyTo: '1',
      }),
    ];
    const run = await replayLore(inbounds, { self: 'alice' });
    const h = historyOf(
      run.steps.map((s) => s.event),
      inbounds,
      { version: '0.60.0', made: 'now' }
    );
    expect(h.events.map((e) => e.type)).toContain('loregame.sent');
  });

  it('gives a /usa answered with a captionless photo, a JSON export’s (#33)', async () => {
    const inbounds = [
      msg('1', '-1001', T, {
        senderUsername: 'bob',
        senderId: '2000',
        text: '/usa@LoreGameBot pigna',
      }),
      msg('2', '-1001', T + 1000, {
        senderUsername: 'LoreGameBot',
        text: '',
        media: { kind: 'photo' },
        replyTo: '1',
      }),
    ];
    const run = await replayLore(inbounds, { self: 'alice' });
    const h = historyOf(
      run.steps.map((s) => s.event),
      inbounds,
      { version: '0.71.0', made: 'now' }
    );
    expect(h.events).toMatchObject([
      {
        type: 'loregame.usePicture',
        chat: '-1001',
        typed: 'pigna',
        command: '1',
        answer: '2',
        media: 'photo',
      },
    ]);
  });

  it('leaves out a creation’s media where the export tells none', () => {
    const e = (media: string | null) =>
      ({
        type: 'loregame.generated',
        t: T,
        chat: '-1001',
        answer: '1',
        media,
      }) as unknown as BusEvent;
    const h = historyOf([e(null), e('photo')], [msg('1', '-1001', T)], {
      version: '0.85.0',
      made: 'now',
    });
    expect(h.events.map((x) => x['media'])).toEqual([undefined, 'photo']);
  });

  it('leaves out the generators’ flows: the live parser’s alone (#27)', async () => {
    const inbounds = [
      msg('1', '@LoreGameBot', T, { own: true, text: '/generaoggetto' }),
      msg('2', '@LoreGameBot', T + 1000, {
        senderUsername: 'LoreGameBot',
        text: "Inserisci il nome dell'oggetto.",
        replyTo: '1',
      }),
    ];
    const run = await replayLore(inbounds, { self: 'alice' });
    const events = run.steps.map((s) => s.event);
    expect(events.map((e) => e.type)).toContain('loregame.flow');
    const h = historyOf(events, inbounds, { version: '0.66.0', made: 'now' });
    expect(h.events.map((e) => e.type)).not.toContain('loregame.flow');
  });

  it('names each person by their id too, as the live account’s directory would', () => {
    const people = peopleOf([
      msg('1', 'Il Lobby', T + MIN, { senderUsername: 'Bob', senderId: '2001' }),
      // Earlier: the latest id of a username wins.
      msg('2', 'Il Lobby', T, { senderUsername: 'bob', senderId: '2000' }),
      msg('3', 'Il Lobby', T, { own: true, senderId: '1000' }),
      msg('4', 'Il Lobby', T, { senderUsername: 'carol' }),
    ]);
    expect(people).toEqual({
      byName: new Map([
        ['bob', '2001'],
        ['alice', '1000'],
      ]),
      owner: '1000',
    });
    const e = (o: Record<string, unknown>) => ({ type: 'loregame.gift', t: T, ...o }) as BusEvent;
    expect(
      withRefs(
        e({
          player: { username: 'BOB' },
          to: { username: 'alice' },
          toOwner: true,
          leader: { username: 'carol' },
          members: [{ player: { username: 'bob' } }, { player: { id: '9' } }],
        }),
        people
      )
    ).toEqual(
      e({
        player: { id: '2001' },
        to: { id: '1000' },
        toOwner: true,
        // Not heard: by username alone, as live.
        leader: { username: 'carol' },
        members: [{ player: { id: '2001' } }, { player: { id: '9' } }],
      })
    );
    // An id the parser gave is kept; the owner's own, theirs; nothing named, nothing given.
    expect(withRefs(e({ player: { id: '7' } }), people)).toMatchObject({ player: { id: '7' } });
    expect(withRefs(e({ player: { username: 'zed' }, owner: true }), people)).toMatchObject({
      player: { id: '1000' },
    });
    expect(
      withRefs(e({ player: { username: 'zed' }, owner: true }), { byName: new Map(), owner: null })
    ).toMatchObject({ player: { username: 'zed' } });
    expect(withRefs(e({ player: null }), people)).toMatchObject({ player: null });
    expect(withRefs(e({ chat: 'x' }), people)).toEqual(e({ chat: 'x' }));
    // A username no message gives an id of: the known one's; a message's wins.
    const known = peopleOf([msg('1', 'Il Lobby', T, { senderUsername: 'bob', senderId: '2000' })], {
      '2999': 'bob',
      '5000': 'Dave',
    });
    expect(known.byName).toEqual(
      new Map([
        ['bob', '2000'],
        ['dave', '5000'],
      ])
    );
  });

  it("names players as the account's people directory does, by their id", () => {
    // The account's directory: each person with a username, by id.
    expect(
      usernamesOfPeople([
        { id: '2000', username: 'bob', name: 'Bob', bot: false, seen: 1 },
        { id: '3000', username: null, name: 'Carol' },
        { id: '4000', username: '' },
        null,
      ])
    ).toEqual({ '2000': 'bob' });
    expect(usernamesOfPeople({ people: [] })).toEqual({});
  });

  it('maps an HTML export’s chats to their ids, and reads its options', () => {
    expect(
      withChats([msg('1', 'Il Lobby', T), msg('2', '@LoreGameBot', T)], { 'Il Lobby': '-1001' })
    ).toMatchObject([{ chat: '-1001' }, { chat: '@LoreGameBot' }]);
    expect(optionOf(['/x', '--out', 'h.json', '--names'], 'out')).toEqual({
      value: 'h.json',
      rest: ['/x', '--names'],
    });
    expect(optionOf(['/x'], 'out')).toEqual({ rest: ['/x'] });
    expect(optionOf(['/x', '--out'], 'out')).toEqual({ rest: ['/x'] });
  });
});
