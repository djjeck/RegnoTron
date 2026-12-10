import { describe, expect, it } from 'vitest';
import { type Heard } from './bans.ts';
import { USE_WINDOW_MS, UseWatch } from './uses.ts';

const T = Date.parse('2026-12-10T12:00:00Z');
const GROUP = '-1001';
const DM = '@LoreGameBot';
const URL_A = 'https://example.net/pigna.jpg';
const PREVIEW = { kind: 'preview' as const, url: URL_A, photo: true };
const TEXT = '​La pigna ti guarda.';

let n = 100;
/** A message heard at `time`: a player's, in the group, unless it says otherwise. */
const said = (
  senderUsername: string,
  text: string,
  time: number,
  m: Partial<Heard> = {}
): Heard => ({ chat: GROUP, senderUsername, text, time, id: String(n++), ...m });
/** The bot's standalone answer with a link preview's picture, unless it says otherwise. */
const answer = (time: number, m: Partial<Heard> = {}): Heard =>
  said('LoreGameBot', TEXT, time, { media: PREVIEW, ...m });

describe("a /usa's standalone answer (#37)", () => {
  it('pairs with the one /usa waiting in its chat, bare or addressed to the bot', () => {
    const w = new UseWatch('LoreGameBot');
    const usa = said('bob', '/usa@LoreGameBot pigna', T);
    expect(w.answer(usa, 'alice')).toBeUndefined();
    // Other players' messages, and the bot's other answers, in between.
    const lore = said('carol', '/lore', T);
    w.answer(lore, 'alice');
    expect(
      w.answer(
        said('LoreGameBot', 'Hai ottenuto un sasso!', T, { replyTo: lore.id as string }),
        'alice'
      )
    ).toBeUndefined();
    expect(w.answer(said('LoreGameBot', 'Il mercato è aperto.', T), 'alice')).toBeUndefined();
    const a = answer(T + 500);
    expect(w.answer(a, 'alice')).toEqual({
      player: 'bob',
      owner: false,
      reply: { url: URL_A, pending: false },
      asked: T,
      command: usa.id,
    });
    expect(w.paired(GROUP, a.id as string)).toMatchObject({ command: usa.id });
    expect(w.paired(GROUP, 'other')).toBeUndefined();
    // Answered: another answer finds none waiting.
    expect(w.answer(answer(T + 600), 'alice')).toBeUndefined();
    // Bare, and pending.
    const bare = said('bob', '/usa pigna', T + 1000);
    w.answer(bare, 'alice');
    expect(
      w.answer(
        answer(T + 1000, { media: { kind: 'preview', photo: false, pending: true } }),
        'alice'
      )
    ).toMatchObject({ command: bare.id, reply: { url: null, pending: true } });
  });

  it('pairs none of several waiting, nor one past the window, nor a preview without a picture', () => {
    const w = new UseWatch('LoreGameBot');
    w.answer(said('bob', '/usa pigna', T), 'alice');
    w.answer(said('carol', '/usa sasso', T + 100), 'alice');
    expect(w.answer(answer(T + 200), 'alice')).toBeUndefined();
    // Bob's past the window, Carol's not: Carol's.
    expect(w.answer(answer(T + USE_WINDOW_MS + 50), 'alice')).toMatchObject({ player: 'carol' });
    // Bob's alone waiting, past it: none.
    expect(w.answer(answer(T + USE_WINDOW_MS + 150), 'alice')).toBeUndefined();
    // A preview without a picture, a photo, a text: no answer.
    const usa = said('bob', '/usa pigna', T + 10 * USE_WINDOW_MS);
    w.answer(usa, 'alice');
    const t = T + 10 * USE_WINDOW_MS;
    expect(w.answer(answer(t, { media: { kind: 'preview', photo: false } }), 'alice')).toBe(
      undefined
    );
    expect(w.answer(answer(t, { media: { kind: 'photo' } }), 'alice')).toBeUndefined();
    expect(w.answer(said('LoreGameBot', 'Ciao.', t), 'alice')).toBeUndefined();
    // Still waiting: the next answer is its.
    expect(w.answer(answer(t), 'alice')).toMatchObject({ command: usa.id });
  });

  it('pairs a script’s /usa after a burst answered by text, the burst past the window', () => {
    const w = new UseWatch('LoreGameBot');
    // A burst of /usa, each answered by a text of the bot's own: none ends its wait.
    for (let i = 0; i < 7; i++) {
      const t = T + i * 15_000;
      w.answer(said(i % 2 === 0 ? 'bob' : 'carol', '/usa sasso', t), 'alice');
      expect(w.answer(said('LoreGameBot', 'Hai usato un sasso.', t), 'alice')).toBeUndefined();
    }
    // The script item's, a few seconds after the last: its answer, three seconds later.
    const usa = said('dave', '/usa@LoreGameBot pigna', T + 6 * 15_000 + 3_000);
    w.answer(usa, 'alice');
    expect(w.answer(answer(T + 6 * 15_000 + 6_000), 'alice')).toMatchObject({
      player: 'dave',
      command: usa.id,
    });
  });

  it('ends a /usa’s wait at a reply to it, which it never pairs itself', () => {
    const w = new UseWatch('LoreGameBot');
    const usa = said('bob', '/usa pigna', T);
    w.answer(usa, 'alice');
    expect(
      w.answer(answer(T, { replyTo: usa.id as string, media: { kind: 'photo' } }), 'alice')
    ).toBeUndefined();
    expect(w.answer(answer(T + 100), 'alice')).toBeUndefined();
    // Another command: no /usa.
    w.answer(said('bob', '/usare pigna', T + 200), 'alice');
    expect(w.answer(answer(T + 300), 'alice')).toBeUndefined();
  });

  it('pairs the owner’s, heard or told, in private as in the group; none in private without one', () => {
    const w = new UseWatch('LoreGameBot');
    // In private, nothing waiting: none's.
    expect(w.answer(answer(T, { chat: DM }), 'alice')).toBeUndefined();
    w.answer(said('alice', '/usa@LoreGameBot pigna', T, { chat: DM, own: true }), 'alice');
    expect(w.answer(answer(T, { chat: DM }), 'alice')).toMatchObject({
      player: 'alice',
      owner: true,
    });
    w.sent({ chat: GROUP, id: '900', t: T, command: '/usa pigna' });
    expect(w.answer(answer(T + 100), 'alice')).toMatchObject({ owner: true, command: '900' });
    // A send without an id: no command to name.
    w.sent({ chat: GROUP, t: T + 200, command: '/usa pigna' });
    expect(w.answer(answer(T + 300), 'alice')).toBeUndefined();
    // A flow's input waits for nothing.
    w.sent({ chat: GROUP, id: '901', t: T + 400, command: '/usa pigna' }, true);
    expect(w.answer(answer(T + 500), 'alice')).toBeUndefined();
  });

  it('pairs an answer heard before its /usa, the owner’s own heard late (#16)', () => {
    const w = new UseWatch('LoreGameBot');
    const a = answer(T, { id: '501' });
    expect(w.answer(a, 'alice')).toBeUndefined();
    w.answer(said('alice', '/usa@LoreGameBot pigna', T, { id: '500', own: true }), 'alice');
    expect(w.takeLate()).toEqual([
      {
        message: a,
        answer: {
          player: 'alice',
          owner: true,
          reply: { url: URL_A, pending: false },
          asked: T,
          command: '500',
        },
      },
    ]);
    expect(w.paired(GROUP, '501')).toMatchObject({ command: '500' });
    // A reply heard before its command: its wait ended, no answer.
    const r = answer(T + 100, { id: '511', replyTo: '510', media: { kind: 'photo' } });
    w.answer(r, 'alice');
    w.sent({ chat: GROUP, id: '510', t: T + 100, command: '/usa pigna' });
    expect(w.takeLate()).toEqual([]);
    expect(w.answer(answer(T + 200), 'alice')).toBeUndefined();
  });
});
