import { type BusEvent, type Inbound } from '@megabottron1999/core';
import { GENERATED_EVENT } from '@regnotron/game-bots/plugins/loregame.ts';
import { describe, expect, it } from 'vitest';
import { chatsOf } from './cli.ts';
import { creationsSeedOf } from './seed.ts';

// Invented players and creations; the ids are made up.
const T = Date.parse('2026-09-01T10:00:00Z');
const MIN = 60_000;
const GROUP = '-1001000000001';
const msg = (id: string, senderUsername: string, senderId: string, m: Partial<Inbound> = {}) =>
  ({
    account: 'telegram:alice',
    network: 'telegram',
    chat: GROUP,
    id,
    senderUsername,
    senderId,
    text: '',
    time: T,
    playback: false,
    ...m,
  }) as Inbound;
const made = (o: Record<string, unknown>, min: number): BusEvent =>
  ({
    type: GENERATED_EVENT,
    t: T + min * MIN,
    chat: GROUP,
    player: { username: 'Bob Rossi' },
    owner: false,
    kind: 'item',
    name: 'La lampada blu 💡',
    code: 'B2',
    gained: null,
    reward: 0,
    cost: 0,
    removed: null,
    text: null,
    answer: '9',
    ...o,
  }) as unknown as BusEvent;

describe('the creations seed', () => {
  it('ties each creation to the id of the command its confirmation replies to', () => {
    const inbounds = [
      msg('1', 'Bob Rossi', '2000', { text: '/generaoggetto' }),
      msg('2', 'LoreGameBot', '9000', {
        text: "Stai per generare l'oggetto La lampada blu 💡. Sei sicuro?",
        replyTo: '1',
      }),
      msg('3', 'Carla', '3000', { text: '/generastoria', time: T + MIN }),
      msg('4', 'LoreGameBot', '9000', {
        text: 'Stai per generare una nuova storia che recita: Un drago dorme.',
        replyTo: '3',
        time: T + MIN,
      }),
      msg('5', 'Alice', '1000', { own: true, text: '/generaguardiano', time: T + 2 * MIN }),
      msg('6', 'LoreGameBot', '9000', {
        text: 'Stai per generare il guardiano Gino. Sei sicuro?',
        replyTo: '5',
        time: T + 2 * MIN,
      }),
      // A confirmation replying to a message the exports do not hold: no one's.
      msg('7', 'LoreGameBot', '9000', {
        text: "Stai per generare l'oggetto Il sasso. Sei sicuro?",
        replyTo: '99',
      }),
    ];
    const events = [
      made({}, 1),
      made(
        {
          player: { username: 'Carla' },
          kind: 'story',
          name: null,
          code: 'B1',
          text: 'Un drago dorme.',
          answer: '10',
        },
        2
      ),
      made(
        {
          player: { username: 'Alice' },
          owner: true,
          kind: 'guardian',
          name: 'Gino',
          code: 'L3',
          answer: '11',
        },
        3
      ),
      made({ name: 'Il sasso', answer: '12', player: { username: 'Dario' } }, 4),
      // Long after its confirmation: no one's.
      made({ answer: '13' }, 40),
      // Before the season.
      made({ answer: '14' }, -60),
      { type: 'loregame.turn', t: T } as unknown as BusEvent,
    ];
    const { seed, read, unmatched } = creationsSeedOf(events, inbounds, T);
    expect(read).toBe(5);
    expect(unmatched).toBe(2);
    expect(seed.creations).toEqual([
      {
        kind: 'item',
        name: 'La lampada blu 💡',
        code: 'B2',
        text: null,
        at: new Date(T + MIN).toISOString(),
        chat: GROUP,
        message: '9',
        author: { player: { id: '2000' }, via: 'seen' },
      },
      expect.objectContaining({
        kind: 'story',
        text: 'Un drago dorme.',
        author: { player: { id: '3000' }, via: 'seen' },
      }),
      expect.objectContaining({
        kind: 'guardian',
        name: 'Gino',
        author: { player: { id: '1000' }, via: 'seen' },
      }),
      // Tied to no id: kept, of no author.
      expect.objectContaining({ name: 'Il sasso', author: { player: null, via: 'seen' } }),
      expect.objectContaining({ message: '13', author: { player: null, via: 'seen' } }),
    ]);
    // Without a season, every one read; without the owner's id, theirs is no one's; nor is one
    // before its confirmation.
    const all = creationsSeedOf(
      events,
      inbounds.filter((m) => m.own !== true)
    );
    expect(all.read).toBe(6);
    expect(
      all.seed.creations.filter((c) => c.author.player !== null).map((c) => c.message)
    ).toEqual(['9', '10']);
    expect(all.seed.creations).toHaveLength(6);
  });
});

describe('an HTML export’s chats', () => {
  it('take the id the state keeps them by, each by its title', () => {
    const inbounds = [
      msg('1', 'Bob Rossi', '2000', { chat: 'Il Lobby', text: '/generaoggetto' }),
      msg('2', 'LoreGameBot', '9000', {
        chat: 'Il Lobby',
        text: "Stai per generare l'oggetto La lampada blu 💡. Sei sicuro?",
        replyTo: '1',
      }),
    ];
    const events = [{ ...made({}, 1), chat: 'Il Lobby' } as BusEvent];
    expect(
      creationsSeedOf(events, inbounds, undefined, { 'Il Lobby': GROUP }).seed.creations
    ).toMatchObject([{ chat: GROUP, message: '9' }]);
    // Without one, its title.
    expect(creationsSeedOf(events, inbounds).seed.creations).toMatchObject([{ chat: 'Il Lobby' }]);
  });

  it('take their id in what an item made usable holds too', () => {
    const inbounds = [
      msg('1', 'Bob Rossi', '2000', { chat: 'Il Lobby', text: '/generautilizzo' }),
      msg('3', 'LoreGameBot', '9000', {
        chat: 'Il Lobby',
        text: "Stai per rendere usabile l'oggetto una pigna. Lo script …",
        replyTo: '1',
      }),
    ];
    const content = { chat: 'Il Lobby', message: '2', media: null, kind: 'other', text: null };
    const usable = { kind: 'utility', name: 'una pigna', code: null, what: 'lo script' };
    const event = (c: unknown) =>
      ({ ...made({ ...usable, content: c }, 1), chat: 'Il Lobby' }) as BusEvent;
    const seeded = (c: unknown) =>
      creationsSeedOf([event(c)], inbounds, undefined, { 'Il Lobby': GROUP }).seed.creations;
    expect(seeded(content)).toMatchObject([
      { what: 'lo script', content: { ...content, chat: GROUP } },
    ]);
    expect(seeded(undefined)).toMatchObject([{ content: null }]);
  });

  it('are given on the command line, each `--chat <title>=<id>`', () => {
    expect(chatsOf(['/x', '--chat', 'Il Lobby = 2=-1001', '--out', 'f.json'])).toEqual({
      rest: ['/x', '--out', 'f.json'],
      chats: { 'Il Lobby = 2': '-1001' },
    });
    expect(() => chatsOf(['--chat', 'Il Lobby'])).toThrow('--chat needs <title>=<chat id>');
    expect(() => chatsOf(['--chat'])).toThrow('--chat needs');
  });
});
