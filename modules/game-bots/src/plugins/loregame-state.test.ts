import { type InboundMedia, parseManifest, readAnswer } from '@megabottron1999/core';
import { HOLD_MS } from '@megabottron1999/turns/turn-parser.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unfetchableText, unmatchedText } from '#src/item-pictures.ts';
import { IDENTIFIED_EVENT, initialPlayer, initialState, reduce } from '#src/loregame-state.ts';
import { mediaIdOf } from '#src/media.ts';
import { bootState, GROUP, MIN, OWNER_ID, T0 } from '#test/state-run.ts';
import { loregamePlugin } from './loregame.ts';
import {
  amendInput,
  idsIn,
  loregameStatePlugin,
  plugins,
  resolvedWho,
  staleText,
  withPlayerRefs,
} from './loregame-state.ts';

/** `v`, frozen through: a change of it in place throws. */
function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreeze(x);
  }
  return v;
}

// The reducer never changes the state it is handed, and the state it returns is never changed by a
// query or a later event (MegaBotTron1999's D224, D227): every state of these tests is frozen, so
// that a change in place throws, and the queries' answers kept by the state's identity hold.
vi.mock('#src/loregame-state.ts', async (load) => {
  const m = await load<typeof import('#src/loregame-state.ts')>();
  return {
    ...m,
    reduce: (s: Parameters<typeof m.reduce>[0], e: Parameters<typeof m.reduce>[1]) =>
      deepFreeze(m.reduce(deepFreeze(s), e)),
  };
});

/** How many times a player's reach was worked out (the walk), its answers kept by the state. */
const walks = vi.hoisted(() => ({ n: 0 }));
vi.mock('#src/reach.ts', async (load) => {
  const m = await load<typeof import('#src/reach.ts')>();
  return {
    ...m,
    reachOf: (...args: Parameters<typeof m.reachOf>) => {
      walks.n += 1;
      return m.reachOf(...args);
    },
  };
});

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loregame-state-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * A history of no event whose start is `since` (a reset, as tools/lore-history finds it), put in
 * the node's store under `d`: the next start rebuilds the state from the log, from that start (#28).
 */
const startAt = (d: string, since: string): void => {
  const docs = path.join(d, 'data', 'instances', 'loregame-state');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(
    path.join(docs, 'history.json'),
    JSON.stringify({ format: 1, version: '0.65.0', made: since, since, chats: {}, events: [] })
  );
};

// Invented places and items; the bot's own phrases are the game's.
const HEADER = 'Lore - Il Bosco Inventato ⛅️ [B1]\n\nUna storia.';
const gain = (item: string, level = ''): string =>
  `${HEADER}\nHai ottenuto ${item}!${level === '' ? '' : `\n\n${level}`}`;
const LEVEL_UP = [
  '🎉 Congratulazioni, hai raggiunto il livello 3! 🎉',
  'Ottieni:',
  '> 30 monete',
  '> 1 punto /abilita',
  '> 2 una scatola di sassi 📦 [X] [usabile]',
].join('\n');

describe('the loregame-state node', () => {
  it('is a state on the parser’s turns, its pins the owner’s first look', async () => {
    expect(plugins).toEqual([loregameStatePlugin]);
    const m = parseManifest(loregameStatePlugin.manifest);
    expect(m.id).toBe('loregame-state');
    expect(m.kinds).toEqual(['state']);
    expect(m.inputs).toMatchObject({
      events: { type: 'events', namespace: 'loregame' },
      // The parser a shell player's sends are handed to (MegaBotTron1999's D141).
      parser: { type: 'interface', members: ['actions.sent'], bind: { node: 'loregame' } },
      // The account's photos, for the pictures (D151): optional.
      photo: {
        type: 'interface',
        members: ['actions.photo', 'actions.file'],
        contract: { 'actions.file': { optional: true } },
        optional: true,
      },
    });
    expect(Object.keys(m.events ?? {})).toEqual([
      'loregame-state.changed',
      'loregame-state.banned',
      'loregame-state.unbanned',
      'loregame-state.accumuloReady',
      'loregame-state.accumuloUsed',
      'loregame-state.statsDrift',
      'loregame-state.accumuloDrift',
      'loregame-state.marketUpdated',
      'loregame-state.shopChanged',
      'loregame-state.discovery',
      'loregame-state.created',
      'loregame-state.creationAmended',
      'loregame-state.itemsCatalogued',
      'loregame-state.itemNamesRaised',
      'loregame-state.itemNamesSettled',
      'loregame-state.itemNamesAnswered',
      'loregame-state.menuLookFound',
      'loregame-state.missingItemAnswered',
      'loregame-state.missingItemsAnswered',
      'loregame-state.missingItemFound',
    ]);
    expect(Object.keys(m.interface.state ?? {})).toEqual([
      'get',
      'freshness',
      'discoveries',
      'discovery',
      'creations',
      'creation',
      'bestiary',
      'itemPictures',
      'ban',
      'accumulo',
      'mark',
      'player',
      'stat',
      'profile',
      'profilePicture',
      'bans',
      'inventory',
      'places',
      'guardians',
      'market',
      'marketHistory',
      'investments',
      'shop',
      'shopSeen',
      'catalogue',
      'recipes',
      'recipe',
      'trip',
      'reach',
      'players',
      'holders',
      'count',
      'health',
      'held',
      'itemNames',
      'itemName',
      'itemLinks',
      'missingItems',
      'menuLooks',
      // The owner's readiness, for a shell player (D141).
      'ready',
      'commands',
      'bot',
      // A picture's bytes, by its id.
      'media',
    ]);
    expect(Object.keys(m.interface.actions ?? {})).toEqual([
      'sent',
      'amendCreation',
      'catalogueForwarded',
      'bestiaryForwarded',
      'answerItemNames',
      'answerMissingItem',
      'answerMissingItems',
    ]);
    expect(m.config?.parse({})).toEqual({ pin: ['inventory.held', 'owner.as_of'] });
    const run = await bootState(dir);
    expect(run.core.graphProblems()).toEqual([]);
    expect(run.core.status().every((s) => s.state === 'running')).toBe(true);
    await run.core.stop();
  });

  it('adds what the owner’s turns gain, their count and a level-up’s items', async () => {
    const run = await bootState(dir);
    await run.turn(gain('un sasso [B1]'));
    await run.turn(gain('2x un sasso [B1]'));
    await run.turn(gain('una pigna (0 - 1) [M1] [equipaggiabile 🗡]', LEVEL_UP));
    expect(run.read('held')).toEqual({
      'un sasso': 3,
      'una pigna': 1,
      'una scatola di sassi 📦': 2,
    });
    expect(run.read('count', { name: 'un sasso' })).toBe(3);
    expect(run.read('count', { name: 'un orso' })).toBe(0);
    expect(run.read('get', { path: 'inventory.held' })).toBe(3);
    expect(run.read('get', { path: 'inventory.items.una scatola di sassi 📦' })).toEqual({
      qty: 2,
      exact: false,
      date: new Date(T0 + 62 * 60_000).toISOString(),
      via: 'level-up',
      rarity: 'X',
      tags: ['usabile'],
    });
    expect(run.read('get', { path: 'inventory.items.una pigna' })).toMatchObject({
      via: 'drop',
      rarity: 'M1',
      tags: ['equipaggiabile 🗡'],
    });
    // Three drops, and the level-up's items, an event of its own.
    expect(run.read('freshness', { section: 'inventory' })).toMatchObject({
      deltas: 4,
      uncertain: 0,
    });
    await run.core.stop();
  });

  it('changes nothing for a turn that gains nothing, and marks a cut-off one uncertain', async () => {
    const run = await bootState(dir);
    await run.turn(gain('un sasso [B1]'));
    await run.turn('Non è passato abbastanza tempo! Riprova fra 5 minuti.');
    await run.turn(
      `${HEADER}\nDurante il tuo cammino compare un orso [L4]!\nIl combattimento inizia...\nun orso [L4] sconfigge alice [L2]!\n\nTorni a casa dolorante e a mani vuote...`
    );
    expect(run.read('held')).toEqual({ 'un sasso': 1 });
    // Each turn charges the accumulo, but only the gain changed the inventory.
    const sections = (): string[][] =>
      run.of('loregame-state.changed').map((c) => c['sections'] as string[]);
    expect(sections().filter((s) => s.includes('inventory'))).toHaveLength(1);
    await run.turn(`${HEADER}\n${'x'.repeat(1024)}`);
    expect(run.read('held')).toEqual({ 'un sasso': 1 });
    expect(run.read('freshness', { section: 'inventory' })).toMatchObject({
      deltas: 2,
      uncertain: 1,
    });
    expect(run.of('loregame-state.changed').at(-1)).toMatchObject({
      refreshed: expect.arrayContaining(['inventory']),
    });
    expect(sections().at(-1)).not.toContain('inventory');
    await run.core.stop();
  });

  it('keeps an item named like an object’s own property', async () => {
    const run = await bootState(dir);
    await run.turn(gain('__proto__ [B1]'));
    await run.turn(gain('__proto__ [B1]'));
    expect(run.read('count', { name: '__proto__' })).toBe(2);
    expect(run.read('count', { name: 'constructor' })).toBe(0);
    await run.core.stop();
  });

  it('resumes after a restart, applying each turn once, those missed while down included', async () => {
    const first = await bootState(dir);
    await first.turn(gain('2x un sasso [B1]'));
    await first.core.stop();
    const second = await bootState(dir, { at: T0 + 3 * 60 * 60_000 });
    expect(second.read('held')).toEqual({ 'un sasso': 2 });
    await second.turn(gain('un sasso [B1]'));
    expect(second.read('held')).toEqual({ 'un sasso': 3 });
    await second.core.stop();
  });
});

// A ban is the bot's reply to any message of a banned player's; the date is Rome's.
const BAN = 'Sei stato bannato fino al 06/11/2026, 18:00:00.';
const BAN_END = Date.parse('2026-11-06T17:00:00Z');
const BAN_ISO = new Date(BAN_END).toISOString();

describe('the loregame parser’s bans', () => {
  it('declares a ban a refusal, ahead of the ok, holding nothing back in the outbox', () => {
    const { answers } = parseManifest(loregamePlugin.manifest);
    const turn = (outcome: object) => ({ chat: '@LoreGameBot', outcome });
    const banned = readAnswer(
      answers,
      'loregame.turn',
      turn({ kind: 'banned', bot: 'LoreGameBot', until: BAN_END }),
      T0
    );
    expect(banned?.answer).toMatchObject({ status: 'refused', reason: 'banned' });
    // The state holds the commands (MegaBotTron1999's D142): the answer holds none back.
    expect(banned?.answer).not.toHaveProperty('retryAt');
    expect(banned?.commands).toEqual([
      '/lore',
      '/avventura',
      '/l',
      '/lore@LoreGameBot',
      '/avventura@LoreGameBot',
      '/l@LoreGameBot',
    ]);
    // What else a turn brings is still the ok it was.
    const ok = readAnswer(
      answers,
      'loregame.turn',
      { ...turn({ kind: 'gain', bot: 'LoreGameBot' }), retryAt: T0 + 15 * MIN },
      T0
    );
    expect(ok?.answer).toMatchObject({ status: 'ok', reason: 'rest' });
  });

  it('reads the owner’s ban in private as an outcome, not drift, and holds the player until it ends', async () => {
    const dir2 = path.join(dir, 'a');
    const run = await bootState(dir2);
    expect(run.rest()).toBeUndefined();
    await run.owner('/lore');
    await run.bot(BAN);
    expect(run.of('loregame.turn')).toMatchObject([
      { outcome: { kind: 'banned', until: BAN_END } },
    ]);
    expect(run.core.drift().find((d) => d.parser === 'loregame')).toMatchObject({ unread: 0 });
    expect(run.read('ban')).toEqual({ until: BAN_ISO, since: new Date(T0).toISOString() });
    expect(run.read('get', { path: 'owner.player' })).toEqual({ username: 'alice' });
    expect(run.rest()).toEqual({ until: BAN_END, why: 'the owner is banned' });
    // A shell player asks each command's readiness: every one is held until the ban ends.
    for (const r of Object.values(run.ready()))
      expect(r).toMatchObject({ ready: false, until: BAN_END, why: 'the owner is banned' });
    // The ban answers every message, not only a turn's: each is the same news, once.
    await run.owner('/zaino');
    await run.bot(BAN);
    expect(run.of('loregame.ban')).toHaveLength(1);
    expect(run.of('loregame-state.banned')).toMatchObject([
      { player: { username: 'alice' }, until: BAN_ISO, owner: true },
    ]);
    // Its end passes: the player may go on.
    run.clock.advance(6 * 60 * MIN);
    expect(run.rest()).toBeUndefined();
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('keeps every player’s ban, named from the message the bot replies to in the group', async () => {
    const run = await bootState(path.join(dir, 'b'), { group: true });
    const bob = await run.group('bob', '/lore@LoreGameBot');
    await run.group('LoreGameBot', BAN, { replyTo: bob });
    const carol = await run.group('carol', 'ciao a tutti');
    await run.group('LoreGameBot', 'Sei stato bannato fino al 07/11/2026.', { replyTo: carol });
    // The owner's own message in the group, by hand: the owner's ban.
    const mine = await run.group('', '/l', { own: true });
    await run.group('LoreGameBot', BAN, { replyTo: mine });
    // Unknown whom: older than what it heard.
    await run.group('LoreGameBot', BAN, { replyTo: '1' });
    expect(run.read('bans')).toEqual({
      bob: { until: BAN_ISO, since: new Date(T0).toISOString() },
      carol: { until: '2026-11-07T23:00:00.000Z', since: new Date(T0).toISOString() },
      alice: { until: BAN_ISO, since: new Date(T0).toISOString() },
    });
    expect(run.read('ban')).toMatchObject({ until: BAN_ISO });
    expect(run.read('ban', { player: 'bob' })).toMatchObject({ until: BAN_ISO });
    expect(run.read('ban', { player: 'dave' })).toBeNull();
    expect(run.of('loregame-state.banned').map((e) => [e['player'], e['owner']])).toEqual([
      [{ username: 'bob' }, false],
      [{ username: 'carol' }, false],
      [{ username: 'alice' }, true],
    ]);
    // Another's ban in the group is not the owner's: the actor keeps playing. The owner's turn is
    // read once the bans before it, which answer no send, are held a moment (MegaBotTron1999's
    // D248).
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.rest()).toEqual({ until: BAN_END, why: 'the owner is banned' });
    expect(run.of('loregame.turn')).toHaveLength(1);
    await run.core.stop();
  });

  it('ends a ban when the bot serves the player again, told once, and when it runs out', async () => {
    const run = await bootState(path.join(dir, 'c'), { group: true });
    const bob = await run.group('bob', '/lore');
    await run.group('LoreGameBot', BAN, { replyTo: bob });
    const carol = await run.group('carol', '/lore');
    await run.group('LoreGameBot', BAN, { replyTo: carol });
    run.clock.advance(MIN);
    const again = await run.group('bob', '/lore');
    await run.group('LoreGameBot', 'Storia\nHai ottenuto un sasso [B1]!', { replyTo: again });
    expect(Object.keys(run.read('bans') as object)).toEqual(['carol']);
    expect(run.of('loregame.unban')).toHaveLength(1);
    expect(run.of('loregame-state.unbanned')).toMatchObject([
      { player: { username: 'bob' }, owner: false, reason: 'lifted' },
    ]);
    // Carol's runs out, and the next event drops it.
    run.clock.advance(6 * 60 * MIN);
    const dave = await run.group('dave', '/lore');
    await run.group('LoreGameBot', BAN.replace('06/11', '07/11'), { replyTo: dave });
    expect(Object.keys(run.read('bans') as object)).toEqual(['dave']);
    expect(run.of('loregame-state.unbanned').at(-1)).toMatchObject({
      player: { username: 'carol' },
      reason: 'expired',
    });
    await run.core.stop();
  });

  it('keeps the bans across a restart, and the owner’s still holds the player', async () => {
    const dir2 = path.join(dir, 'd');
    const run = await bootState(dir2, { group: true });
    const bob = await run.group('bob', '/lore');
    await run.group('LoreGameBot', BAN, { replyTo: bob });
    await run.owner('/lore');
    await run.bot(BAN);
    await run.core.stop();
    const again = await bootState(dir2, { group: true, at: T0 + 30 * MIN });
    expect(Object.keys(again.read('bans') as object)).toEqual(['bob', 'alice']);
    expect(again.rest()).toEqual({ until: BAN_END, why: 'the owner is banned' });
    // The same ban again is not news; the parser knew it.
    await again.owner('/lore');
    await again.bot(BAN);
    expect(again.of('loregame.ban')).toHaveLength(0);
    // Served again (the bot lifts bans early): the owner's rest is over.
    await again.owner('/lore');
    await again.bot('Hai ottenuto un sasso [B1]!');
    expect(again.of('loregame.unban')).toHaveLength(1);
    expect(again.rest()).toMatchObject({ why: 'its rest after a turn' });
    await again.core.stop();
  });

  it('adds the bans to a state kept before there were any', async () => {
    const dir2 = path.join(dir, 'e');
    const run = await bootState(dir2);
    await run.turn(gain('un sasso [B1]'));
    await run.core.stop();
    // The state of 0.4.0: no bans, no owner's name, one store version behind.
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state'));
    expect(file).toBeDefined();
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file as string), 'utf8'));
    delete kept.state.bans;
    delete kept.state.owner.name;
    fs.writeFileSync(path.join(docs, file as string), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 0 }));
    const again = await bootState(dir2);
    expect(again.read('bans')).toEqual({});
    expect(again.read('held')).toEqual({ 'un sasso': 1 });
    await again.core.stop();
  });
});

// The accumulo: the line a turn carries while it is full, and the bot's answers to /accumulo.
const MARK = '🔋 /accumulo pronto!';
const lit = (item: string): string => `${HEADER}\n\n${MARK}\nHai ottenuto ${item}!`;
const SHORT = (n: number, max: number): string =>
  `Accumulo non ancora sufficiente!\n\nIl tuo accumulo: ${n}/${max}`;
const USED =
  '🔋 IL TUO ACCUMULO SI ATTIVA! Ti senti di nuovo pronto per vivere una nuova storia! /lore';
const acc = (run: { read: (n: string) => unknown }) =>
  run.read('accumulo') as Record<string, unknown> & { drift: Record<string, unknown>[] };

describe('the loregame parser’s accumulo', () => {
  it('declares what the parser publishes, beside the turns', () => {
    const { events } = parseManifest(loregamePlugin.manifest);
    expect(Object.keys(events ?? {})).toEqual([
      'loregame.sent',
      'loregame.turn',
      'loregame.answer',
      'loregame.reply',
      'loregame.ban',
      'loregame.unban',
      'loregame.accumulo',
      'loregame.health',
      'loregame.training',
      'loregame.levelUp',
      'loregame.profile',
      'loregame.skills',
      'loregame.equipment',
      'loregame.inventory',
      'loregame.travel',
      'loregame.gift',
      'loregame.renamed',
      'loregame.neutral',
      'loregame.requirements',
      'loregame.playerTurn',
      'loregame.playerAccumulo',
      'loregame.market',
      'loregame.investments',
      'loregame.invest',
      'loregame.cashout',
      'loregame.company',
      'loregame.shop',
      'loregame.purchase',
      'loregame.generated',
      'loregame.content',
      'loregame.used',
      'loregame.usePicture',
      'loregame.recipes',
      'loregame.recipe',
      'loregame.recipeMade',
      'loregame.ingredients',
      'loregame.reset',
      'loregame.flow',
      'loregame.flowRefused',
    ]);
  });

  it('counts the turns against the bot’s word: its counter, the line of a full one, a use', async () => {
    const run = await bootState(path.join(dir, 'f'));
    await run.owner('/accumulo');
    await run.bot(SHORT(1, 3));
    expect(run.of('loregame.accumulo')).toMatchObject([
      { chat: '@LoreGameBot', result: 'short', count: 1, max: 3 },
    ]);
    // It is no turn, and no drift: the parser claims no reply to a command that is not a turn's.
    expect(run.of('loregame.turn')).toHaveLength(0);
    expect(acc(run)).toMatchObject({ count: 1, exact: true, max: 3, ready: false, drift: [] });
    // Two turns; the second finds it full, and says so.
    await run.turn(gain('un sasso [B1]'));
    await run.turn(lit('un sasso [B1]'));
    expect(run.of('loregame.turn').at(-1)).toMatchObject({
      outcome: { kind: 'gain', accumulo: { ready: true, sure: true } },
    });
    expect(acc(run)).toMatchObject({ count: 3, ready: true, drift: [] });
    expect(run.of('loregame-state.accumuloReady')).toMatchObject([
      { count: 3, max: 3, via: 'turn' },
    ]);
    // Used: the count starts again.
    await run.owner('/acc');
    await run.bot(USED);
    expect(run.of('loregame-state.accumuloUsed')).toMatchObject([{ turns: 3, exact: true }]);
    expect(acc(run)).toMatchObject({ count: 0, ready: false, locked: null });
    expect(acc(run).used_at).toBe(new Date(run.clock.now()).toISOString());
    expect(run.core.drift().find((d) => d.parser === 'loregame')).toMatchObject({ unread: 0 });
    await run.core.stop();
  });

  it('reports where our count and the bot’s word part: a full accumulo no turn announced', async () => {
    const run = await bootState(path.join(dir, 'g'));
    await run.owner('/accumulo');
    await run.bot(SHORT(1, 3));
    for (let i = 0; i < 3; i++) await run.turn(gain('un sasso [B1]'));
    // Counted 4 against a maximum of 3, and the bot never said it was full.
    expect(acc(run)).toMatchObject({ count: 4, ready: false });
    expect(acc(run).drift).toMatchObject([{ kind: 'late', counted: 3, max: 3 }]);
    expect(run.of('loregame-state.accumuloDrift')).toMatchObject([
      { kind: 'late', counted: 3, said: null, max: 3 },
    ]);
    await run.core.stop();
  });

  it('answers a level gate only after the command, and empties the accumulo', async () => {
    const run = await bootState(path.join(dir, 'h'));
    await run.turn(gain('un sasso [B1]'));
    expect(acc(run)).toMatchObject({ count: 1, exact: false });
    await run.bot('Devi essere almeno di livello 4!');
    expect(run.of('loregame.accumulo')).toHaveLength(0);
    await run.owner('/accumulo');
    await run.bot('Devi essere almeno di livello 4!');
    expect(run.of('loregame.accumulo')).toMatchObject([{ result: 'locked', level: 4 }]);
    expect(acc(run)).toMatchObject({ locked: 4, count: 0, exact: true });
    await run.core.stop();
  });

  it('pairs the group’s answers with the owner’s command among the other players’', async () => {
    const run = await bootState(path.join(dir, 'i'), { group: true });
    // Bob asks, then the owner; the bot answers each in order, in messages of its own.
    await run.group('bob', '/acc');
    await run.group('alice', '/accumulo@LoreGameBot', { own: true });
    await run.group('LoreGameBot', SHORT(9, 20));
    expect(run.of('loregame.accumulo')).toHaveLength(0);
    await run.group('LoreGameBot', SHORT(4, 20));
    expect(run.of('loregame.accumulo')).toMatchObject([
      { chat: '-1001', result: 'short', count: 4, max: 20 },
    ]);
    expect(acc(run)).toMatchObject({ count: 4, exact: true });
    // The shell's parser pairs the owner's answer as the watch did (D248), Bob's being none of the
    // owner's (held a moment for a send told late, the owner's behind it): the answer to the
    // owner's command, with its length, which the readiness records.
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.of('loregame.answer')).toMatchObject([
      {
        chat: '-1001',
        command: '/accumulo',
        outcome: { kind: 'nothing', reason: 'cooldown', result: 'short', count: 4 },
        answer: { length: SHORT(4, 20).length },
      },
    ]);
    expect(run.of('loregame.answer')[0]?.t).toBe(T0);
    expect(run.ready()['/accumulo']).toMatchObject({
      answer: { t: T0, length: SHORT(4, 20).length },
    });
    // Another player's alone is no one's of ours.
    await run.group('carol', '/acc');
    await run.group('LoreGameBot', USED);
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.of('loregame.accumulo')).toHaveLength(1);
    expect(run.of('loregame.answer')).toHaveLength(1);
    expect(acc(run)).toMatchObject({ count: 4, used_at: null });
    await run.core.stop();
  });

  it('keeps the accumulo across a restart, and adds it to a state kept before there was one', async () => {
    const dir2 = path.join(dir, 'j');
    const run = await bootState(dir2);
    await run.owner('/accumulo');
    await run.bot(SHORT(2, 3));
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const again = await bootState(dir2);
    expect(acc(again)).toMatchObject({ count: 3, exact: true, max: 3, ready: true });
    await again.core.stop();
    // The state of 0.5.0: bans, no accumulo, one store version behind.
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.accumulo;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 1 }));
    const migrated = await bootState(dir2);
    expect(acc(migrated)).toMatchObject({ count: 0, exact: false, max: null, ready: false });
    expect(migrated.read('held')).toEqual({ 'un sasso': 1 });
    await migrated.core.stop();
  });

  it('adds the readiness to a state kept before there was one (0.15.0)', async () => {
    const dir2 = path.join(dir, 'k');
    const run = await bootState(dir2);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    expect(kept.state.readiness).toBeDefined();
    delete kept.state.readiness;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 3 }));
    const migrated = await bootState(dir2);
    expect(migrated.read('held')).toEqual({ 'un sasso': 1 });
    await migrated.core.stop();
  });
});

describe("the bot's health, kept by 0.50.0", () => {
  it('is up where 0.50.0 kept a `slow` it no longer tells', async () => {
    const dir2 = path.join(dir, 'slow');
    const run = await bootState(dir2);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    kept.state.health = { ...kept.state.health, state: 'slow', reason: 'the probe was answered' };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    // Back before 0.50.1's migration (and those after it), which run again.
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 22 }));
    const migrated = await bootState(dir2);
    expect(migrated.read('health')).toMatchObject({
      state: 'up',
      reason: 'the probe was answered',
    });
    await migrated.core.stop();
  });
});

describe('the accumulo, for a shell player', () => {
  const ready = (run: { ready: () => Record<string, { ready: boolean; why?: string }> }) =>
    run.ready()['/accumulo'];
  /** The player's send of /accumulo, as it tells the parser, and the bot's reply to it. */
  const play = async (run: Awaited<ReturnType<typeof bootState>>, reply: string): Promise<void> => {
    const id = 'sent-' + String(run.clock.now());
    const r = await run.core.controls.act('loregame', 'sent', {
      chat: '@LoreGameBot',
      id,
      t: run.clock.now(),
      command: '/accumulo',
    });
    expect(r).not.toHaveProperty('error');
    await run.bot(reply, { replyTo: id });
  };

  it('is declared to the player: unlocked by the bot’s word, and no condition to derive', () => {
    // By the state, whose mechanics they are (D141), in the parser's words.
    expect(parseManifest(loregamePlugin.manifest).botCommands).toBeUndefined();
    const m = parseManifest(loregameStatePlugin.manifest);
    expect(m.botUsername).toBe('LoreGameBot');
    // One turn by its name, then its aliases in the owner's order; one accumulo, `/acc` its alias.
    expect(m.botCommands).toEqual([
      { command: '/lore', aliases: ['/avventura', '/l'], turn: true },
      {
        command: '/accumulo',
        aliases: ['/acc'],
        unlock: {},
        // No effect: the player derives no condition from one; the state keeps the game's rules.
      },
      // The training, its cooldown of a day.
      { command: '/allenati', cooldownMin: 1440 },
      // A place's requirements: it asks a place's name, so it is the person's, never played by
      // default.
      { command: '/requisiti', aliases: ['/req'], interactive: true },
      // The shop: listed, ready again when its items change, at midnight in Italy.
      {
        command: '/negozio',
        aliases: ['/shop'],
        resetsAt: { times: ['00:00'], timeZone: 'Europe/Rome' },
      },
    ]);
  });

  it('is ready once a turn says it is full, and its use ends the rest of the next /lore', async () => {
    const run = await bootState(path.join(dir, 'k'));
    expect(ready(run)).toMatchObject({ ready: false, why: 'waits for an unlock' });
    // A turn without the line, then one with a story quoting it: neither is the bot's word.
    await run.owner('/lore');
    await run.bot(gain('un sasso [B1]'));
    run.clock.advance(16 * MIN);
    await run.owner('/lore');
    await run.bot(`${HEADER}\n${MARK}\n${MARK}\n\n${MARK}\nHai ottenuto un sasso [B1]!`);
    expect(ready(run)).toMatchObject({ ready: false });
    run.clock.advance(16 * MIN);
    // The bot's own line: ready, while /lore rests (which is when the player plays it).
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(ready(run)).toMatchObject({ ready: true });
    expect(run.ready()['/lore']).toMatchObject({ ready: false });
    // Used: spent, and /lore may go at once.
    await play(run, USED);
    expect(ready(run)).toMatchObject({ ready: false });
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    expect(run.rest()).toBeUndefined();
    expect(run.of('loregame.answer')).toMatchObject([
      { command: '/accumulo', outcome: { kind: 'accumulo', result: 'used' } },
    ]);
    expect(run.core.drift().find((d) => d.parser === 'loregame')).toMatchObject({ unread: 0 });
    await run.core.stop();
  });

  it('takes /acc as /accumulo, one accumulo by its name', async () => {
    const run = await bootState(path.join(dir, 'o'));
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(run.ready()['/accumulo']).toMatchObject({ ready: true });
    expect(run.ready()).not.toHaveProperty('/acc');
    // The player sends /acc this time.
    const id = 'sent-acc';
    await run.core.controls.act('loregame', 'sent', {
      chat: '@LoreGameBot',
      id,
      t: run.clock.now(),
      command: '/acc',
    });
    await run.bot(USED, { replyTo: id });
    // The shell's parser pairs the answer to its command, by its name: the unlock used up.
    expect(run.of('loregame.answer').at(-1)).toMatchObject({ command: '/accumulo' });
    expect(run.ready()['/accumulo']).toMatchObject({ ready: false, why: 'waits for an unlock' });
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    // The next line makes it ready again.
    run.clock.advance(MIN);
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(run.ready()['/accumulo']).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('holds back a "not yet" until a turn says it is full, for no time, and takes "already ready" as no use', async () => {
    const run = await bootState(path.join(dir, 'l'));
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    // Not yet (a line we trusted): held until a turn's line, not for a time, and spends nothing.
    await play(run, SHORT(17, 20));
    expect(ready(run)).toMatchObject({ ready: false, why: 'waits for an unlock' });
    expect(ready(run)).not.toHaveProperty('until');
    expect(run.ready()['/lore']).toMatchObject({ ready: false });
    expect(run.of('loregame.answer').at(-1)).toMatchObject({
      outcome: { kind: 'nothing', reason: 'cooldown', result: 'short', count: 17, max: 20 },
    });
    expect(run.of('loregame.answer').at(-1)).not.toHaveProperty('retryAt');
    // Full again by a turn's line, however soon, and legal while the turn rests.
    run.clock.advance(16 * MIN);
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(ready(run)).toMatchObject({ ready: true });
    // The rest over, it is illegal: the bot would refuse it, with nothing to end.
    run.clock.advance(16 * MIN);
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    expect(ready(run)).toMatchObject({ ready: false, why: '/lore is not resting: nothing to end' });
    expect(ready(run)).not.toHaveProperty('until');
    // Sent by hand all the same: "already ready", refused, and nothing spent.
    await play(run, 'La lore è già pronta!\n\nIl tuo accumulo: 20/20');
    expect(ready(run)).toMatchObject({ ready: false });
    // The next turn rests, and it is legal again: still full, its line says.
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(ready(run)).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('is withdrawn by a turn without the line: a use it did not hear, or a start that knew nothing', async () => {
    const run = await bootState(path.join(dir, 'l2'), { group: true });
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    expect(ready(run)).toMatchObject({ ready: true });
    // Its /accumulo in the group, whose answer the account never reads; then a turn, unlit.
    await run.group('alice', '/acc', { own: true });
    run.clock.advance(MIN);
    const mine = await run.group('alice', '/lore', { own: true });
    await run.group('LoreGameBot', gain('una perla [B1]'), { replyTo: mine });
    expect(ready(run)).toMatchObject({ ready: false, why: 'waits for an unlock' });
    // A turn cut off, or one quoting the line, says nothing either way.
    run.clock.advance(16 * MIN);
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    run.clock.advance(MIN);
    await run.owner('/lore');
    await run.bot(
      `${HEADER}\n\n🔋 /accumulo pronto!\n🔋 /accumulo pronto!\nHai ottenuto un sasso [B1]!`
    );
    expect(ready(run)).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('is spent by the owner’s own use, by hand, in the group, which the shell cannot pair', async () => {
    const run = await bootState(path.join(dir, 'm'), { group: true });
    await run.group('alice', '/lore', { own: true });
    const turn = run.of('loregame.turn').length;
    const mine = await run.group('alice', '/l', { own: true });
    await run.group('LoreGameBot', lit('un sasso [B1]'), { replyTo: mine });
    expect(run.of('loregame.turn')).toHaveLength(turn + 1);
    expect(ready(run)).toMatchObject({ ready: true });
    // The bot answers /acc in a message of its own; only the parser's watch knows it is the owner's.
    await run.group('alice', '/acc', { own: true });
    await run.group('LoreGameBot', USED);
    expect(ready(run)).toMatchObject({ ready: false, why: 'waits for an unlock' });
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    // Kept across a restart.
    await run.core.stop();
    const again = await bootState(path.join(dir, 'm'), { group: true });
    expect(ready(again)).toMatchObject({ ready: false });
    // The next line makes it ready again.
    again.clock.advance(16 * MIN);
    const next = await again.group('alice', '/lore', { own: true });
    await again.group('LoreGameBot', lit('un sasso [B1]'), { replyTo: next });
    expect(ready(again)).toMatchObject({ ready: true });
    await again.core.stop();
  });

  it('is held, as every command, while the owner is banned, and a ban answering it uses nothing', async () => {
    const run = await bootState(path.join(dir, 'n'));
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    await play(run, BAN);
    expect(ready(run)).toMatchObject({ ready: false, why: 'the owner is banned' });
    expect(run.of('loregame.answer').at(-1)).toMatchObject({
      outcome: { kind: 'nothing', reason: 'cooldown', banned: BAN_END },
    });
    // An answer it cannot read is drift, as a turn's.
    run.clock.advance(7 * 60 * MIN);
    await play(run, 'Qualcosa che il bot non ha mai scritto.');
    expect(run.core.drift().find((d) => d.parser === 'loregame')).toMatchObject({ unread: 1 });
    await run.core.stop();
  });
});

describe("the bot's health", () => {
  it('keeps the outage from its suspicion to its end, a probe answered as any command', async () => {
    const run = await bootState(path.join(dir, 'h'), { group: true });
    expect(run.read('health')).toMatchObject({ state: 'up', outages: [] });
    const bobs = await run.group('bob', '/lore');
    // Four minutes of silence: suspect.
    run.clock.advance(4 * MIN);
    await run.settle();
    expect(run.of('loregame.health')).toMatchObject([
      { state: 'suspect', reason: 'silent for 240 s while a command waited' },
    ]);
    // A probe, sent by another node of the owner's account and told to the parser: unanswered for
    // two minutes, down. The bot's readiness knows nothing of it.
    const before = run.ready();
    await run.owner('/info');
    expect(run.ready()['/lore']).toEqual(before['/lore']);
    expect(run.ready()).not.toHaveProperty('/info');
    run.clock.advance(2 * MIN);
    await run.settle();
    expect(run.read('health')).toMatchObject({
      state: 'down',
      reason: 'a command sent while suspect went unanswered for 120 s',
    });
    // Down: every command held, with no end, for a player (#13).
    for (const r of Object.values(run.ready()))
      expect(r).toMatchObject({ ready: false, why: 'the bot is down' });
    expect(run.ready()['/lore']).not.toHaveProperty('until');
    // Hours later, the replay: catching up, every command free again; then a fresh reply: up.
    run.clock.advance(300 * MIN);
    await run.group('LoreGameBot', 'Stai calmo maschio...', { replyTo: bobs });
    expect(run.read('health')).toMatchObject({ state: 'catching-up' });
    expect(run.ready()['/lore']).toEqual(before['/lore']);
    expect(run.ready()['/negozio']).toMatchObject({ ready: true });
    const carols = await run.group('carol', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: carols });
    expect(run.of('loregame.health').map((e) => e['state'])).toEqual([
      'suspect',
      'down',
      'catching-up',
      'up',
    ]);
    const at = (m: number): string => new Date(T0 + m * MIN).toISOString();
    expect(run.read('health')).toMatchObject({
      state: 'up',
      since: at(306),
      reason: 'a reply in 0 s',
      latency: 0,
      outages: [{ start: at(4), down: at(6), replay: at(306), end: at(306) }],
    });
    await run.core.stop();
  });
});

describe('every player, as the group shows them', () => {
  it('keeps the players of the group and the owner, by username, from their turns and answers', async () => {
    const run = await bootState(path.join(dir, 'p'), { group: true });
    const bobs = await run.group('bob', '/lore@LoreGameBot');
    const answer = await run.group('LoreGameBot', lit('un sasso [B1]'), { replyTo: bobs });
    const mine = await run.group('alice', '/l', { own: true });
    await run.group('LoreGameBot', gain('una perla [B1]'), { replyTo: mine });
    await run.group('bob', '/acc');
    await run.group('LoreGameBot', USED);
    expect(run.of('loregame.playerTurn')).toMatchObject([
      // With the turn command's message and the bot's answer, by their ids.
      {
        player: { username: 'bob' },
        owner: false,
        outcome: { kind: 'gain' },
        message: bobs,
        answer,
      },
      { player: { username: 'alice' }, owner: true, outcome: { kind: 'gain' } },
    ]);
    expect(run.of('loregame.playerAccumulo')).toMatchObject([
      { player: { username: 'bob' }, owner: false, result: 'used' },
    ]);
    expect(run.read('player', { name: 'bob' })).toMatchObject({
      turns: 1,
      accumulo: { ready: false, count: 0, exact: true },
    });
    expect(run.read('player', { name: 'alice' })).toMatchObject({ turns: 1 });
    expect(run.read('player', { name: 'nobody' })).toBeNull();
    // Bob's drop is not the owner's. The owner's is read once Bob's turn before it, which answers
    // no send, is held a moment (MegaBotTron1999's D248).
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.read('held')).toEqual({ 'una perla': 1 });
    await run.core.stop();
  });

  it('pairs the answers the bot replays after an outage, in order, and marks them', async () => {
    const run = await bootState(path.join(dir, 'r'), { group: true });
    // Bob asks; the bot is down. Dave plays, Carol asks, hours later.
    await run.group('bob', '/acc');
    run.clock.advance(60 * MIN);
    const daves = await run.group('dave', '/lore');
    run.clock.advance(120 * MIN);
    const asked = run.clock.now();
    await run.group('carol', '/acc');
    run.clock.advance(120 * MIN);
    // Back: the replay. Dave's turn is refused by the flood guard; Bob, who asked before him, got
    // no answer; Carol's comes of its own, and is hers.
    await run.group('LoreGameBot', 'Stai calmo maschio...', { replyTo: daves });
    await run.group('LoreGameBot', USED);
    expect(run.of('loregame.playerAccumulo')).toEqual([
      expect.objectContaining({
        player: { username: 'carol' },
        result: 'used',
        replayed: true,
        asked,
      }),
    ]);
    await run.core.stop();
  });

  it('adds the players to a state kept before there were any', async () => {
    const dir2 = path.join(dir, 'q');
    const run = await bootState(dir2);
    await run.turn(gain('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 2 }));
    const again = await bootState(dir2);
    expect(again.read('get', { path: 'players' })).toEqual({});
    expect(again.read('held')).toEqual({ 'un sasso': 1 });
    await again.core.stop();
  });
});

describe('a player that plays in the group', () => {
  const sent = async (run: Awaited<ReturnType<typeof bootState>>, command: string) => {
    const id = `sent-${command}-${String(run.clock.now())}`;
    await run.core.controls.act('loregame', 'sent', {
      chat: '-1001',
      id,
      t: run.clock.now(),
      command,
    });
    return id;
  };

  it('pairs the bot’s answer to its /accumulo, which replies to nothing, and frees the next turn', async () => {
    const run = await bootState(path.join(dir, 'r'), { group: true });
    // Its /avventura, which the account never hears come back, and the bot's turn replying to it.
    const turn = await sent(run, '/avventura');
    await run.group('LoreGameBot', lit('un sasso [B1]'), { replyTo: turn });
    expect(run.ready()['/accumulo']).toMatchObject({ ready: true });
    expect(run.ready()['/lore']).toMatchObject({ ready: false });
    expect(run.ready()).not.toHaveProperty('/avventura');
    expect(run.of('loregame.playerTurn')).toMatchObject([
      { player: { username: 'alice' }, owner: true, command: '/avventura' },
    ]);
    // Its /accumulo; the bot's use, a message of its own.
    run.clock.advance(10_000);
    await sent(run, '/accumulo');
    run.clock.advance(1000);
    await run.group('LoreGameBot', USED);
    expect(run.of('loregame.accumulo').at(-1)).toMatchObject({ result: 'used' });
    expect(run.of('loregame.accumulo').at(-1)).not.toHaveProperty('holds');
    // The turn is free again, for the parser as for the player, and the accumulo spent.
    expect(run.rest()).toBeUndefined();
    expect(run.ready()['/lore']).toMatchObject({ ready: true, since: run.clock.now() });
    expect(run.ready()['/accumulo']).toMatchObject({ ready: false });
    // The shell's parser pairs it too (D248): the answer to the player's send, which the
    // readiness records, as in private.
    expect(run.of('loregame.answer')).toMatchObject([
      {
        chat: '-1001',
        command: '/accumulo',
        outcome: { kind: 'accumulo', result: 'used' },
        answer: { length: USED.length },
      },
    ]);
    expect(run.ready()['/accumulo']).toMatchObject({
      answer: { t: run.clock.now(), length: USED.length },
    });
    // The next turn starts its rest as usual.
    run.clock.advance(60_000);
    const next = await sent(run, '/avventura');
    await run.group('LoreGameBot', gain('una perla [B1]'), { replyTo: next });
    expect(run.ready()['/lore']).toMatchObject({ ready: false });
    await run.core.stop();
  });

  it('pairs the answer to its /accumulo heard before its send was told, as the watch does (#16, D248)', async () => {
    const run = await bootState(path.join(dir, 'r2'), { group: true });
    const turn = await sent(run, '/avventura');
    await run.group('LoreGameBot', lit('un sasso [B1]'), { replyTo: turn });
    run.clock.advance(10_000);
    // The bot answers before the player tells its parser of the send, sent the same instant.
    const at = run.clock.now();
    await run.group('LoreGameBot', USED);
    expect(run.of('loregame.answer')).toEqual([]);
    await sent(run, '/accumulo');
    expect(run.of('loregame.accumulo')).toMatchObject([{ chat: '-1001', result: 'used' }]);
    expect(run.of('loregame.answer')).toMatchObject([
      { chat: '-1001', command: '/accumulo', outcome: { kind: 'accumulo', result: 'used' } },
    ]);
    expect(run.ready()['/accumulo']).toMatchObject({
      ready: false,
      answer: { t: at, length: USED.length },
    });
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    // Another player's use, alone, after it: none of the owner's sends, answered already.
    await run.group('bob', '/acc');
    await run.group('LoreGameBot', USED);
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.of('loregame.answer')).toHaveLength(1);
    expect(run.of('loregame.playerAccumulo')).toMatchObject([
      { player: { username: 'alice' }, owner: true },
      { player: { username: 'bob' }, owner: false },
    ]);
    await run.core.stop();
  });

  it('declares the answer to the outbox: a use is the ok, the rest are refusals', () => {
    const { answers } = parseManifest(loregamePlugin.manifest);
    const used = readAnswer(answers, 'loregame.accumulo', { chat: '-1001', result: 'used' }, T0);
    expect(used?.answer).toMatchObject({ status: 'ok', reason: 'used' });
    expect(used?.commands).toEqual([
      '/accumulo',
      '/acc',
      '/accumulo@LoreGameBot',
      '/acc@LoreGameBot',
    ]);
    const short = readAnswer(answers, 'loregame.accumulo', { chat: '-1001', result: 'short' }, T0);
    expect(short?.answer).toMatchObject({ status: 'refused', reason: 'not_ready' });
  });
});

describe('the training, for a shell player', () => {
  const DAY = 24 * 60 * MIN;
  const TRAINED = '🏋🏼 Ti sei allenato! Hai imparato qualcosa di nuovo... (+10)';
  const SOON = (wait: string) =>
    `Non è passato abbastanza tempo dal tuo ultimo allenamento! Riprova fra ${wait}.`;
  const ready = (run: { ready: () => Record<string, { ready: boolean; until?: number }> }) =>
    run.ready()['/allenati'];
  /** The player's send of /allenati, as it tells the parser. */
  const sent = async (run: Awaited<ReturnType<typeof bootState>>, chat: string) => {
    const id = `sent-${String(run.clock.now())}`;
    const r = await run.core.controls.act('loregame', 'sent', {
      chat,
      id,
      t: run.clock.now(),
      command: '/allenati',
    });
    expect(r).not.toHaveProperty('error');
    return id;
  };

  it('is ready until a training, then held a day; a "too soon" holds it for the wait it states', async () => {
    const run = await bootState(path.join(dir, 't1'));
    expect(ready(run)).toMatchObject({ ready: true });
    // In private the bot's success replies to nothing; the shell pairs it, the first after the send.
    await sent(run, '@LoreGameBot');
    run.clock.advance(1000);
    const at = run.clock.now();
    await run.bot(TRAINED);
    expect(run.of('loregame.answer').at(-1)).toMatchObject({
      command: '/allenati',
      outcome: { kind: 'training', learned: 10, extra: 0, gym: null },
    });
    expect(run.of('loregame.training')).toMatchObject([
      { player: { username: 'alice' }, owner: true, result: 'trained', learned: 10 },
    ]);
    expect(ready(run)).toMatchObject({ ready: false, until: at + DAY, why: 'its cooldown' });
    // By hand, a little later: "too soon", with the wait left.
    run.clock.advance(MIN);
    const mine = await sent(run, '@LoreGameBot');
    await run.bot(SOON('23 ore e 59 minuti'), { replyTo: mine });
    expect(ready(run)).toMatchObject({ ready: false, until: at + DAY });
    expect(run.core.drift().find((d) => d.parser === 'loregame')).toMatchObject({ unread: 0 });
    run.clock.advance(DAY);
    expect(ready(run)).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('pairs a training in the group, which replies to nothing, and holds it a day', async () => {
    const run = await bootState(path.join(dir, 't2'), { group: true });
    // Bob trains first; his is not the owner's.
    await run.group('bob', '/allenati');
    await run.group('LoreGameBot', TRAINED.replace('!', ' nella palestra di Una Fazione 🏛!'));
    expect(ready(run)).toMatchObject({ ready: true });
    run.clock.advance(5000);
    await sent(run, '-1001');
    run.clock.advance(1000);
    const at = run.clock.now();
    await run.group('LoreGameBot', `${TRAINED}\n\n💪🏻 +2 extra`);
    expect(run.of('loregame.training')).toMatchObject([
      {
        player: { username: 'bob' },
        owner: false,
        result: 'trained',
        gym: 'Una Fazione 🏛',
        learned: 10,
      },
      { player: { username: 'alice' }, owner: true, result: 'trained', gym: null, extra: 2 },
    ]);
    // The shell's parser pairs the owner's alone, as the watch did (D248): the answer to the
    // player's send, which the readiness records, as in private.
    expect(run.of('loregame.answer')).toMatchObject([
      {
        chat: '-1001',
        command: '/allenati',
        outcome: { kind: 'training', learned: 10, extra: 2, gym: null },
        answer: { length: `${TRAINED}\n\n💪🏻 +2 extra`.length },
      },
    ]);
    expect(ready(run)).toMatchObject({
      ready: false,
      until: at + DAY,
      answer: { t: at, length: `${TRAINED}\n\n💪🏻 +2 extra`.length },
    });
    expect(run.read('player', { name: 'bob' })).toMatchObject({
      training: { seen: 1, unseen: 0 },
    });
    // Bob's "too soon", a day after a training of his the account did not see.
    run.clock.advance(DAY);
    const bobs = await run.group('bob', '/allenati@LoreGameBot');
    await run.group('LoreGameBot', SOON('10 ore'), { replyTo: bobs });
    expect(run.read('player', { name: 'bob' })).toMatchObject({
      training: { seen: 1, unseen: 1 },
    });
    expect(ready(run)).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('pairs the owner’s training, not another player’s identical one before it (D248)', async () => {
    const run = await bootState(path.join(dir, 't5'), { group: true });
    // Bob asks, then the owner's player; the bot answers in order, the same words to each.
    await run.group('bob', '/allenati');
    run.clock.advance(1000);
    await sent(run, '-1001');
    run.clock.advance(1000);
    await run.group('LoreGameBot', TRAINED);
    run.clock.advance(1000);
    const at = run.clock.now();
    await run.group('LoreGameBot', TRAINED);
    // Bob's, none of the owner's, is held a moment for a send told late; the owner's behind it.
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.of('loregame.answer')).toMatchObject([
      { chat: '-1001', command: '/allenati', outcome: { kind: 'training' } },
    ]);
    expect(run.of('loregame.answer')[0]?.t).toBe(at);
    expect(run.of('loregame.training')).toMatchObject([
      { player: { username: 'bob' }, owner: false },
      { player: { username: 'alice' }, owner: true },
    ]);
    expect(ready(run)).toMatchObject({
      ready: false,
      until: at + DAY,
      answer: { t: at, length: TRAINED.length },
    });
    await run.core.stop();
  });

  it('adds what a level-up of the owner’s training gives, and nothing of another player’s', async () => {
    const run = await bootState(path.join(dir, 't3'), { group: true });
    await run.group('bob', '/allenati');
    await run.group('LoreGameBot', `${TRAINED}\n\n${LEVEL_UP}`);
    expect(run.read('held')).toEqual({});
    expect(run.read('player', { name: 'bob' })).toMatchObject({ game: { level: 3 } });
    await run.group('alice', '/allenati', { own: true });
    await run.group('LoreGameBot', `${TRAINED}\n\n${LEVEL_UP}`);
    expect(run.read('held')).toEqual({ 'una scatola di sassi 📦': 2 });
    await run.core.stop();
  });

  it('declares the owner’s answer to the outbox: a training is the ok, "too soon" a refusal', () => {
    const { answers } = parseManifest(loregamePlugin.manifest);
    const at = (payload: object) =>
      readAnswer(
        answers,
        'loregame.training',
        { chat: '-1001', player: { username: 'p' }, ...payload },
        T0
      );
    const ok = at({ owner: true, result: 'trained' });
    expect(ok?.answer).toMatchObject({ status: 'ok', reason: 'trained' });
    expect(ok?.commands).toEqual(['/allenati', '/allenati@LoreGameBot']);
    expect(at({ owner: true, result: 'soon' })?.answer).toMatchObject({
      status: 'refused',
      reason: 'cooldown',
    });
    // Another player's training answers none of the owner's sends.
    expect(at({ owner: false, result: 'trained' })).toBeUndefined();
  });

  it('adds the trainings to the players of a state kept before there were any (0.17.0)', async () => {
    const dir2 = path.join(dir, 't4');
    const run = await bootState(dir2, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players.bob.training;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 4 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('player', { name: 'bob' })).toMatchObject({
      turns: 1,
      training: { seen: 0, unseen: 0, last: null, until: null },
    });
    await again.core.stop();
  });
});

describe('a level-up, whatever brought it', () => {
  it('is the player’s whose message it replies to, any command; in private the owner’s', async () => {
    const run = await bootState(path.join(dir, 'u1'), { group: true });
    // A command no grammar reads, in the group: the reply's level-up is still Bob's.
    const bobs = await run.group('bob', '/usa una pozione');
    await run.group('LoreGameBot', `Hai usato una pozione!\n\n${LEVEL_UP}`, { replyTo: bobs });
    // One that replies to nothing and pairs with no training: nobody's.
    await run.group('LoreGameBot', `Qualcosa accade.\n\n${LEVEL_UP}`);
    expect(run.of('loregame.levelUp')).toMatchObject([
      { player: { username: 'bob' }, owner: false, level: 3, coins: 30, skillPoints: 1 },
    ]);
    expect(run.read('player', { name: 'bob' })).toMatchObject({
      game: { level: 3 },
      xp: { level_ups: [{ level: 3, xp: null }] },
    });
    expect(run.read('held')).toEqual({});
    // In private, the owner's, whatever it answers.
    await run.bot(`Una ricetta completata!\n\n${LEVEL_UP}`);
    expect(run.of('loregame.levelUp').at(-1)).toMatchObject({
      player: { username: 'alice' },
      owner: true,
    });
    expect(run.read('held')).toEqual({ 'una scatola di sassi 📦': 2 });
    await run.core.stop();
  });

  it('adds the XP to the players of a state kept before there was any (0.18.0)', async () => {
    const dir2 = path.join(dir, 'u2');
    const run = await bootState(dir2, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players.bob.xp;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 5 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('player', { name: 'bob' })).toMatchObject({
      turns: 1,
      xp: { seen: 0, since_level: null, level_ups: [] },
    });
    await again.core.stop();
  });
});

describe('a profile, any player’s', () => {
  const PROFILE = (player: string, level: number, xp: number) =>
    [
      `👤 ${player}`,
      '',
      '👥 Nessuna azienda',
      '',
      `Livello ${level} (${xp} ⚔️)`,
      '▓░░░░░░░░░ 10.00%',
      '',
      'Il Bene 😇',
      'Episodio 1.200',
      '0 Ricette completate',
      '1.250 ₭',
      '',
      'Armatura 🛡 - (vuoto)',
      'Amuleto 🩺 - (vuoto)',
      'Arma 🗡 - una spatola (3 - 8)',
      '',
      '🔋 Stoccaggio II',
      '',
      '🎭 Effetti',
      '  - Neutralizzato (2 ore)',
      '',
      '',
      'Attualmente in Il Bosco Inventato ⛅️ [B1]',
    ].join('\n');

  it('is kept for the player it names, each stat queried alone, and sets their level and XP', async () => {
    const run = await bootState(path.join(dir, 'v1'), { group: true });
    // Bob's, which the owner asked for in the group: it names him.
    const asked = await run.group('alice', '/info bob', { own: true });
    await run.group('LoreGameBot', PROFILE('bob', 3, 233), { replyTo: asked });
    expect(run.of('loregame.profile')).toMatchObject([
      { player: { username: 'bob' }, owner: false, xp: 233 },
    ]);
    expect(run.read('profile', { player: 'bob', stat: 'level' })).toBe(3);
    expect(run.read('profile', { player: 'bob', stat: 'equipment.weapon.level' })).toEqual({
      low: 3,
      high: 8,
    });
    expect(run.read('profile', { player: 'bob', stat: 'skills.Stoccaggio' })).toBe(2);
    expect(run.read('profile', { player: 'bob', stat: 'effects' })).toEqual([
      { name: 'Neutralizzato', until: new Date(T0 + 2 * 60 * MIN).toISOString() },
    ]);
    expect(run.read('profile', { player: 'bob', stat: 'nothing.such' })).toBeNull();
    expect(run.read('profile', { player: 'nobody' })).toBeNull();
    expect(run.read('player', { name: 'bob' })).toMatchObject({
      game: { level: 3 },
      stats: { xp: { value: 233, exact: true }, level: { value: 3, exact: true } },
      accumulo: { locked: 4 },
    });
    // Unnamed, the owner's: theirs, in private, names the account.
    expect(run.read('profile', { stat: 'coins' })).toBeNull();
    await run.owner('/me');
    await run.bot(PROFILE('alice', 4, 500));
    expect(run.of('loregame.profile').at(-1)).toMatchObject({
      player: { username: 'alice' },
      owner: true,
    });
    expect(run.read('profile', { stat: 'coins' })).toBe(1250);
    expect(run.read('get', { path: 'owner.player' })).toEqual({ username: 'alice' });
    // A turn of theirs since moves their XP: 1, its win's "+N" besides.
    const turn = await run.group('alice', '/lore', { own: true });
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: turn });
    expect(run.read('player', { name: 'alice' })).toMatchObject({
      stats: { xp: { value: 501, exact: true }, episode: { value: 1201, exact: true } },
    });
    await run.core.stop();
  });

  it('adds the profiles to the players of a state kept before there were any (0.21.1)', async () => {
    const dir2 = path.join(dir, 'v2');
    const run = await bootState(dir2, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players.bob.profile;
    delete kept.state.players.bob.xp.total;
    delete kept.state.players.bob.xp.exact;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 6 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('player', { name: 'bob' })).toMatchObject({
      turns: 1,
      profile: null,
      stats: {},
      stats_drift: [],
      xp: { seen: 1 },
    });
    await again.core.stop();
  });
});

describe('a player’s stats, now', () => {
  const PROFILE = (episode: number, coins: number) =>
    [
      '👤 alice',
      '',
      '👥 Nessuna azienda',
      '',
      'Livello 4 (500 ⚔️)',
      '▓░░░░░░░░░ 6.20%',
      '',
      'Il Bene 😇',
      `Episodio ${episode}`,
      '0 Ricette completate',
      `${coins} ₭`,
      '',
      'Armatura 🛡 - (vuoto)',
      'Amuleto 🩺 - (vuoto)',
      'Arma 🗡 - (vuoto)',
      '',
      '',
      'Attualmente in Altrove [M1]',
    ].join('\n');

  it('answers each stat now, moved by the turns since the profile, and tells a mismatch', async () => {
    const run = await bootState(path.join(dir, 'w1'), { group: true });
    await run.owner('/me');
    await run.bot(PROFILE(100, 50));
    run.clock.advance(MIN);
    const turn = await run.group('alice', '/lore', { own: true });
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: turn });
    expect(run.read('stat', { stat: 'xp' })).toMatchObject({ value: 501, exact: true });
    expect(run.read('stat', { stat: 'episode' })).toMatchObject({ value: 101, exact: true });
    expect(run.read('stat', { stat: 'location.code' })).toMatchObject({ value: 'B1' });
    expect(run.read('stat', { stat: 'nothing' })).toBeNull();
    expect(run.read('stat', { player: 'nobody', stat: 'xp' })).toBeNull();
    // The profile, as the bot gave it, stays as it was.
    expect(run.read('profile', { stat: 'xp' })).toBe(500);
    // The next: coins spent where the parser does not read.
    await run.owner('/me');
    await run.bot(PROFILE(101, 10));
    expect(run.of('loregame-state.statsDrift')).toMatchObject([
      { player: { username: 'alice' }, owner: true, stat: 'xp', expected: 501, said: 500 },
      { player: { username: 'alice' }, owner: true, stat: 'coins', expected: 50, said: 10 },
      {
        player: { username: 'alice' },
        owner: true,
        stat: 'location',
        said: { name: 'Altrove', code: 'M1' },
      },
    ]);
    expect(run.read('stat', { stat: 'coins' })).toMatchObject({ value: 10, exact: true });
    await run.core.stop();
  });

  it('seeds the stats of a state kept before there were any from its profiles (0.22.0)', async () => {
    const dir2 = path.join(dir, 'w2');
    const run = await bootState(dir2);
    await run.owner('/me');
    await run.bot(PROFILE(100, 50));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    const alice = kept.state.players.alice;
    delete alice.stats;
    delete alice.stats_drift;
    alice.xp = { ...alice.xp, total: 507, exact: false };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 7 }));
    const again = await bootState(dir2);
    expect(again.read('stat', { stat: 'xp' })).toMatchObject({ value: 507, exact: false });
    expect(again.read('stat', { stat: 'coins' })).toMatchObject({ value: 50, exact: true });
    expect(again.read('player', { name: 'alice' })).not.toHaveProperty('xp.total');
    await again.core.stop();
  });
});

describe('skills and equipment, as /abilita and /equipaggia answer', () => {
  const PROFILE = [
    '👤 alice',
    '',
    '👥 Nessuna azienda',
    '',
    'Livello 4 (500 ⚔️)',
    '▓░░░░░░░░░ 6.20%',
    '',
    'Il Bene 😇',
    'Episodio 100',
    '0 Ricette completate',
    '50 ₭',
    '',
    'Armatura 🛡 - una pentola (2 - 6)',
    'Amuleto 🩺 - (vuoto)',
    'Arma 🗡 - un mestolo (4)',
    '',
    '🎒 Sciacallaggio II',
    '',
    '',
    'Attualmente in Altrove [M1]',
  ].join('\n');
  const MENU = (sciacallaggio: string, points: number) =>
    [
      `🎒 Sciacallaggio ${sciacallaggio} (${sciacallaggio === 'III' ? 3 : 2}/5) +10% Probabilità di trovare oggetti rari`,
      '🔋 Stoccaggio Ø (0/5) -0 Accumulo massimo necessario',
      '',
      `Punti disponibili: ${points}`,
    ].join('\n');
  /** A command of the owner's in the group, and the bot's answer replying to it. */
  const play = async (
    run: Awaited<ReturnType<typeof bootState>>,
    command: string,
    answer: string
  ) => {
    const id = await run.group('alice', command, { own: true });
    await run.group('LoreGameBot', answer, { replyTo: id });
  };

  it('moves the equipment by each answer, in the slot the gear or the item replaced tells', async () => {
    const run = await bootState(path.join(dir, 'x1'), { group: true });
    await run.owner('/me');
    await run.bot(PROFILE);
    const worn = () => run.read('stat', { stat: 'equipment' });
    // A known item replacing another: its slot, its range.
    await play(run, '/equipaggia mestolo', 'Hai equipaggiato un mestolo!');
    expect(worn()).toMatchObject({ exact: true });
    // A new item replacing the weapon: the weapon's slot, its range not known yet.
    await play(
      run,
      '/equipaggia spatola',
      'Hai rimosso un mestolo!\nHai equipaggiato una spatola!'
    );
    expect(worn()).toMatchObject({
      value: { weapon: { item: 'una spatola', level: null }, armour: { item: 'una pentola' } },
      exact: false,
    });
    expect(run.of('loregame.equipment').at(-1)).toMatchObject({
      player: { username: 'alice' },
      owner: true,
      kind: 'equipped',
      removed: 'un mestolo',
    });
    // The slots listed: checked against what was held exactly (nothing now), and seeded.
    await play(
      run,
      '/equipaggia',
      'Formato non valido! /equipaggia {oggetto}\n\nArmatura 🛡 - una pentola (2 - 6)\nAmuleto 🩺 - (vuoto)\nArma 🗡 - una spatola (1 - 3)'
    );
    expect(worn()).toMatchObject({
      value: { weapon: { item: 'una spatola', level: { low: 1, high: 3 } } },
      exact: true,
    });
    // Taken off: its slot empty, still exact.
    await play(run, '/equipaggia pentola', 'Hai rimosso una pentola!');
    expect(worn()).toMatchObject({ value: { armour: null }, exact: true });
    // A refusal, or an answer to another command, changes nothing.
    await play(run, '/equipaggia sasso', "Non possiedi l'oggetto!");
    await play(run, '/usa pentola', 'Hai equipaggiato una pentola!');
    expect(worn()).toMatchObject({ value: { armour: null }, exact: true });
    // The next profile disagrees on the armour: told.
    await run.owner('/me');
    await run.bot(PROFILE.replace('Arma 🗡 - un mestolo (4)', 'Arma 🗡 - una spatola (1 - 3)'));
    expect(run.of('loregame-state.statsDrift')).toMatchObject([
      { stat: 'equipment', expected: { armour: null }, said: { armour: { item: 'una pentola' } } },
    ]);
    await run.core.stop();
  });

  it('checks and seeds the skills and the points left by the menu, and counts a level-up’s', async () => {
    const run = await bootState(path.join(dir, 'x2'), { group: true });
    await run.owner('/me');
    await run.bot(PROFILE);
    await play(run, '/abilita', MENU('II', 1));
    expect(run.of('loregame.skills').at(-1)).toMatchObject({
      player: { username: 'alice' },
      points: 1,
    });
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 1, exact: true });
    expect(run.read('stat', { stat: 'skills' })).toMatchObject({ value: { Sciacallaggio: 2 } });
    expect(run.of('loregame-state.statsDrift')).toEqual([]);
    // A level-up gives a point; the menu replying to another command is not read.
    await run.bot(
      'Hai finito una ricetta!\n\n🎉 Congratulazioni, hai raggiunto il livello 5! 🎉\nOttieni:\n> 50 monete\n> 1 punto /abilita'
    );
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 2 });
    await play(run, '/info', MENU('III', 0));
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 2 });
    // A point spent with the buttons, which the account does not hear: the next menu shows a level
    // more and a point less, a purchase, not a mismatch.
    const skillDrift = () =>
      run
        .of('loregame-state.statsDrift')
        .filter((d) => d['stat'] === 'skills' || d['stat'] === 'skill_points');
    await play(run, '/abilita', MENU('III', 1));
    expect(skillDrift()).toEqual([]);
    expect(run.read('stat', { stat: 'skills' })).toMatchObject({ value: { Sciacallaggio: 3 } });
    // The last point spent, told by a profile alone: the points follow, exact.
    await run.owner('/me');
    await run.bot(PROFILE.replace('Sciacallaggio II', 'Sciacallaggio IV'));
    expect(skillDrift()).toEqual([]);
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 0, exact: true });
    // Points the state cannot explain: a mismatch.
    await play(run, '/abilita', MENU('III', 4));
    expect(skillDrift()).toMatchObject([
      { stat: 'skills', expected: { Sciacallaggio: 4 }, said: { Sciacallaggio: 3 } },
      { stat: 'skill_points', expected: 0, said: 4 },
    ]);
    await run.core.stop();
  });

  it('adds the gear to the players of a state kept before there was any (0.23.0)', async () => {
    const dir2 = path.join(dir, 'x3');
    const run = await bootState(dir2);
    await run.owner('/me');
    await run.bot(PROFILE);
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players.alice.gear;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 8 }));
    const again = await bootState(dir2);
    expect(again.read('get', { path: 'players.alice.gear' })).toEqual({
      'una pentola': { slot: 'armour', level: { low: 2, high: 6 } },
      'un mestolo': { slot: 'weapon', level: { low: 4, high: 4 } },
    });
    await again.core.stop();
  });
});

describe('the skills menu, as its buttons change it (D144)', () => {
  // A simulation: the bot's edits are as its menus read (docs/game-bots.md §5.6), not yet seen live.
  const PROFILE = (skills: string) =>
    [
      '👤 alice',
      '',
      '👥 Nessuna azienda',
      '',
      'Livello 4 (840 ⚔️)',
      '▓▓▓▓▓▓▓▓▓░ 97.84%',
      '',
      'Il Bene 😇',
      'Episodio 700',
      '0 Ricette completate',
      '50 ₭',
      '',
      'Armatura 🛡 - (vuoto)',
      'Amuleto 🩺 - (vuoto)',
      'Arma 🗡 - (vuoto)',
      '',
      skills,
      '',
      '',
      'Attualmente in Altrove [M1]',
    ].join('\n');
  const MENU = (stoccaggio: number, points: number) =>
    [
      '🎒 Sciacallaggio II (2/5) +10% Probabilità di trovare oggetti rari',
      `🔋 Stoccaggio ${stoccaggio === 0 ? 'Ø' : 'I'} (${stoccaggio}/5) -${stoccaggio} Accumulo massimo necessario`,
      "💪🏻 Calistenico I (1/5) +2 Forza extra dall'allenamento",
      '',
      `Punti disponibili: ${points}`,
    ].join('\n');
  const WON = (learned: number, levelUp = '') =>
    [
      'Lore - Il Bosco Inventato ⛅️ [B1]',
      '',
      'Una storia.',
      'Durante il tuo cammino compare un orso [L3]!',
      'Il combattimento inizia...',
      `Alice [L4] sconfigge un orso [L3]! Hai imparato qualcosa di nuovo... (+${learned})`,
      `Hai ottenuto un sasso [B1]!${levelUp}`,
    ].join('\n');
  const UP =
    '\n\n🎉 Congratulazioni, hai raggiunto il livello 5! 🎉\nOttieni:\n> 50 monete\n> 1 punto /abilita';

  it('follows a point spent at the level-up, exactly, and reads no other edit', async () => {
    const run = await bootState(path.join(dir, 'y1'), { group: true });
    const mine = async (command: string, answer: string) => {
      const id = await run.group('alice', command, { own: true });
      return { id, answer: await run.group('LoreGameBot', answer, { replyTo: id }) };
    };
    await run.owner('/me');
    await run.bot(PROFILE('🎒 Sciacallaggio II\n💪🏻 Calistenico I'));
    await mine('/abilita', MENU(0, 0));
    // The turn that reaches 848: level 5, a point.
    run.clock.advance(MIN);
    const turn = await mine('/lore', WON(7, UP));
    expect(run.read('stat', { stat: 'level' })).toMatchObject({ value: 5, exact: true });
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 1, exact: true });
    // The menu, then Stoccaggio pressed: the bot edits the menu.
    run.clock.advance(MIN);
    const menu = await mine('/abilita', MENU(0, 1));
    const said = run.clock.now();
    run.clock.advance(5000);
    await run.edit(menu.answer, MENU(1, 0), { replyTo: menu.id, time: said });
    expect(run.of('loregame.skills').at(-1)).toMatchObject({
      player: { username: 'alice' },
      edited: true,
      points: 0,
      t: run.clock.now(),
    });
    expect(run.read('stat', { stat: 'skills' })).toMatchObject({
      value: { Sciacallaggio: 2, Stoccaggio: 1, Calistenico: 1 },
      exact: true,
    });
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 0, exact: true });
    // A purchase, not a mismatch; the same menu again (its buttons taken off) changes nothing.
    await run.edit(menu.answer, MENU(1, 0), { replyTo: menu.id, time: said });
    expect(run.of('loregame-state.statsDrift')).toEqual([]);
    // No other edit is read: a turn the bot edits is not a second turn, nor a menu answering
    // another command a menu.
    const turns = run.of('loregame.turn').length + run.of('loregame.playerTurn').length;
    await run.edit(turn.answer, WON(7, UP), { replyTo: turn.id, time: said });
    const other = await mine('/info', 'Un attimo...');
    await run.edit(other.answer, MENU(0, 9), { replyTo: other.id, time: said });
    expect(run.of('loregame.turn').length + run.of('loregame.playerTurn').length).toBe(turns);
    expect(run.read('stat', { stat: 'skill_points' })).toMatchObject({ value: 0 });
    // The next profile agrees.
    await run.owner('/me');
    await run.bot(
      PROFILE('🎒 Sciacallaggio II\n🔋 Stoccaggio I\n💪🏻 Calistenico I')
        .replace('Livello 4 (840 ⚔️)', 'Livello 5 (848 ⚔️)')
        .replace('▓▓▓▓▓▓▓▓▓░ 97.84%', '░░░░░░░░░░ 0.00%')
        .replace('Episodio 700', 'Episodio 701')
        .replace('50 ₭', '100 ₭')
        .replace('Altrove [M1]', 'Il Bosco Inventato ⛅️ [B1]')
    );
    expect(run.of('loregame-state.statsDrift')).toEqual([]);
    await run.core.stop();
  });
});

describe('the inventory, as /zaino and /i list it', () => {
  const PAGE = (first: boolean, last: boolean) => [[first ? '🔒' : '◀️', last ? '🔒' : '▶️']];
  const ITEM = (name: string, qty: number) => `> ${name} [B1] x${qty}`;

  it('takes a listing followed page by page to its last as the whole inventory', async () => {
    const run = await bootState(path.join(dir, 'z1'), { group: true });
    const t0 = run.clock.now();
    // A drop the listing will not show: given away, say, where the account did not see.
    const turn = await run.group('alice', '/lore', { own: true });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: turn });
    const asked = await run.group('alice', '/zaino', { own: true });
    const first = [`alice, hai:`, ITEM('un sasso', 2), ITEM('una perla', 1)].join('\n');
    const id = await run.group('LoreGameBot', first, {
      replyTo: asked,
      buttons: PAGE(true, false),
    });
    // A page alone is a part: what it lists, exact; the rest as it was.
    expect(run.read('inventory', {})).toMatchObject({
      listed: null,
      items: { 'un sasso': { qty: 2, exact: true }, 'una pigna': { qty: 1, exact: false } },
    });
    run.clock.advance(3000);
    await run.edit(id, ITEM('una conchiglia', 5), {
      replyTo: asked,
      time: t0,
      buttons: PAGE(false, false),
    });
    run.clock.advance(3000);
    await run.edit(id, ITEM('una piuma', 1), {
      replyTo: asked,
      time: t0,
      buttons: PAGE(false, true),
    });
    expect(run.of('loregame.inventory').map((e) => e['page'])).toEqual([
      { first: true, last: false },
      { first: false, last: false },
      { first: false, last: true },
    ]);
    expect(run.read('held')).toEqual({
      'un sasso': 2,
      'una perla': 1,
      'una conchiglia': 5,
      'una piuma': 1,
    });
    expect(run.read('inventory', {})).toMatchObject({
      listed: new Date(run.clock.now()).toISOString(),
      held: 4,
    });
    expect(run.of('loregame-state.statsDrift')).toEqual([]);
    // A drop since: none was held, exactly.
    const next = await run.group('alice', '/lore', { own: true });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: next });
    expect(run.read('get', { path: 'inventory.items.una pigna' })).toMatchObject({
      qty: 1,
      exact: true,
    });
    // A listing of one page that says otherwise: a mismatch.
    const again = await run.group('alice', '/zaino', { own: true });
    await run.group(
      'LoreGameBot',
      [
        'alice, hai:',
        ITEM('un sasso', 2),
        ITEM('una perla', 1),
        ITEM('una conchiglia', 4),
        ITEM('una piuma', 1),
        ITEM('una pigna', 1),
      ].join('\n'),
      { replyTo: again, buttons: PAGE(true, true) }
    );
    expect(run.of('loregame-state.statsDrift')).toMatchObject([
      { stat: 'inventory', expected: { 'una conchiglia': 5 }, said: { 'una conchiglia': 4 } },
    ]);
    await run.core.stop();
  });

  it('keeps every player’s, tells who holds an item, and takes a part for a part', async () => {
    const run = await bootState(path.join(dir, 'z2'), { group: true });
    // A short inventory shows no buttons at all: one page, all of it (D145's `[]`).
    const bobs = await run.group('bob', '/i');
    await run.group('LoreGameBot', ['bob, hai:', ITEM('un sasso', 7)].join('\n'), {
      replyTo: bobs,
      buttons: [],
    });
    // The owner's, from an export: no buttons, a part; and filtered, a part.
    const mine = await run.group('alice', '/zaino', { own: true });
    await run.group('LoreGameBot', ['alice, hai:', ITEM('un sasso', 2)].join('\n'), {
      replyTo: mine,
    });
    const filtered = await run.group('alice', '/i perla', { own: true });
    await run.group(
      'LoreGameBot',
      ['Filtri attivi: perla', '', 'alice, hai:', ITEM('una perla', 1)].join('\n'),
      {
        replyTo: filtered,
        buttons: PAGE(true, true),
      }
    );
    expect(run.read('inventory', {})).toMatchObject({ listed: null, held: 2 });
    expect(run.read('inventory', { player: 'bob' })).toMatchObject({
      listed: expect.any(String),
      held: 1,
    });
    expect(run.read('holders', { item: 'un sasso' })).toEqual([
      { player: { username: 'bob' }, qty: 7, exact: true },
      { player: { username: 'alice' }, qty: 2, exact: true },
    ]);
    // Every player known, the owner first.
    expect(run.read('players')).toEqual([{ username: 'alice' }, { username: 'bob' }]);
    // An empty inventory has no pages: it is whole.
    const carols = await run.group('carol', '/zaino');
    await run.group('LoreGameBot', 'carol, il tuo inventario è vuoto!', { replyTo: carols });
    expect(run.read('inventory', { player: 'carol' })).toMatchObject({
      held: 0,
      listed: expect.any(String),
    });
    expect(run.read('inventory', { player: 'nobody' })).toBeNull();
    await run.core.stop();
  });

  it('adds the inventories to a state kept before there were any (0.25.0)', async () => {
    const dir2 = path.join(dir, 'z3');
    const run = await bootState(dir2, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.inventory.listed;
    delete kept.state.players.bob.inventory;
    delete kept.state.players.bob.listing;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 9 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('inventory', {})).toMatchObject({ listed: null });
    expect(again.read('inventory', { player: 'bob' })).toEqual({
      held: 0,
      items: {},
      listed: null,
    });
    await again.core.stop();
  });
});

describe('the places, as /vai and /v answer', () => {
  it('moves a player, takes what entering consumed, and keeps what each place takes', async () => {
    const run = await bootState(path.join(dir, 'v9'), { group: true });
    await run.owner('/me');
    await run.bot(
      [
        '👤 alice',
        '',
        '👥 Nessuna azienda',
        '',
        'Livello 5 (900 ⚔️)',
        '▓░░░░░░░░░ 10.90%',
        '',
        'Il Bene 😇',
        'Episodio 700',
        '0 ₭',
        '',
        'Armatura 🛡 - (vuoto)',
        'Amuleto 🩺 - (vuoto)',
        'Arma 🗡 - (vuoto)',
        '',
        '',
        'Attualmente in Il Bosco Inventato ⛅️ [B1]',
      ].join('\n')
    );
    const play = async (command: string, answer: string) => {
      const id = await run.group('alice', command, { own: true });
      await run.group('LoreGameBot', answer, { replyTo: id });
    };
    await play('/zaino', 'alice, hai:\n> un sasso [M4] x2\n> una pigna [M5] x1');
    await play(
      '/vai monte',
      "Non hai accesso a Il Monte Finto 🗻 [M6]!\n\nRequisiti d'accesso per Il Monte Finto 🗻 [M6] (oggetti consumati all'arrivo)\n> Livello 6\nTi serve:\n> una piuma [M5]\nHai già:\n> un sasso [M4]"
    );
    expect(run.read('places')).toMatchObject({
      M6: { level: 6, items: [{ item: 'una piuma' }, { item: 'un sasso' }] },
    });
    await play(
      '/vai valle',
      'WOOSH! Sei arrivato alla Stagione La Valle Finta 🌄 [M5]!\n\nPer entrare, hai consumato i seguenti oggetti\n> un sasso [M4]\n> una pigna [M5]'
    );
    expect(run.read('stat', { stat: 'location' })).toMatchObject({
      value: { name: 'La Valle Finta 🌄', code: 'M5' },
      exact: true,
    });
    expect(run.read('held')).toEqual({ 'un sasso': 1 });
    expect(run.read('get', { path: 'inventory.items.una pigna' })).toMatchObject({
      qty: 0,
      exact: true,
    });
    // Where one is, and where one can go.
    await play(
      '/v',
      "Ti trovi nella stagione La Valle Finta 🌄 [M5]\n\nRequisiti d'accesso (oggetti consumati all'arrivo)\n> Livello 5\n> un sasso [M4]\n> una pigna [M5]\n\nPuoi andare in:\n> 🔒 Il Monte Finto 🗻 [M6]\n> Il Bosco Inventato ⛅️ [B1]"
    );
    expect(run.read('places')).toMatchObject({
      M5: { level: 5, exits: [{ code: 'M6' }, { code: 'B1' }] },
      M6: { level: 6 },
    });
    // An arrival tells what the place takes now: M5 takes what it consumed.
    expect(run.read('places')).toMatchObject({
      M5: { items: [{ item: 'un sasso' }, { item: 'una pigna' }], guardians: [] },
    });
    // Down, nothing taken: the place takes nothing.
    await play('/vai bosco', 'WOOSH! Sei arrivato alla Stagione Il Bosco Inventato ⛅️ [B1]!');
    expect(run.read('held')).toEqual({ 'un sasso': 1 });
    expect(run.read('places')).toMatchObject({ B1: { items: [] } });
    await run.core.stop();
  });

  it('plans a trip: its way, and what each step takes of the player, up or down', async () => {
    const run = await bootState(path.join(dir, 'v11'), { group: true });
    await run.owner('/me');
    await run.bot(
      [
        '👤 alice',
        '',
        '👥 Nessuna azienda',
        '',
        'Livello 5 (900 ⚔️)',
        '▓░░░░░░░░░ 10.90%',
        '',
        'Il Bene 😇',
        'Episodio 700',
        '0 ₭',
        '',
        'Armatura 🛡 - (vuoto)',
        'Amuleto 🩺 - (vuoto)',
        'Arma 🗡 - (vuoto)',
        '',
        '',
        'Attualmente in Il Bosco Inventato ⛅️ [B1]',
      ].join('\n')
    );
    const play = async (command: string, answer: string) => {
      const id = await run.group('alice', command, { own: true });
      await run.group('LoreGameBot', answer, { replyTo: id, buttons: [] });
    };
    await play('/zaino', 'alice, hai:\n> un sasso [B2] x1\n> una pigna [B3] x1');
    await play(
      '/v',
      "Ti trovi nella stagione Il Bosco Inventato ⛅️ [B1]\n\nRequisiti d'accesso (oggetti consumati all'arrivo)\n> Livello 1\n\nPuoi andare in:\n> 🔒 Il Prato Finto 🌾 [B2]\n> 🔒 Il Limbo Inventato 🕑 [N1]"
    );
    // B2 told by a refusal, B3 by /requisiti; B3 asks a guardian as well, not made yet.
    await play(
      '/vai prato',
      "Non hai accesso a Il Prato Finto 🌾 [B2]!\n\nRequisiti d'accesso per Il Prato Finto 🌾 [B2] (oggetti consumati all'arrivo)\n> Livello 2\nTi serve:\n> un sasso [B2]"
    );
    await play(
      '/requisiti colle',
      "Requisiti d'accesso per Il Colle Finto ⛰ [B3] (oggetti consumati all'arrivo)\n> Livello 3\nTi serve:\n> una pigna [B3]\n> un sasso [B2]\n> Almeno un guardiano generato da [B2]"
    );
    const at = new Date(run.clock.now()).toISOString();
    expect(run.read('places')).toMatchObject({ B3: { guardians: ['B2'] } });
    expect(run.read('trip', { to: 'B2', at })).toMatchObject({
      from: 'B1',
      route: ['B2'],
      routed: true,
      ok: true,
      steps: [{ code: 'B2', level_ok: true, takes: [{ item: 'un sasso' }], missing: [] }],
    });
    // Two steps: the stone B2 takes is not there for B3 too; no guardian made at B2 yet.
    expect(run.read('trip', { to: 'B3', at })).toMatchObject({
      route: ['B2', 'B3'],
      ok: false,
      steps: [
        { missing: [] },
        { missing: [{ item: 'un sasso' }], guardians: ['B2'], guardians_ok: false },
      ],
    });
    // Refusals tell whether one has been made, by anyone: not yet ("Ti serve:"), then yes ("Hai
    // già:"), whoever was refused.
    const b3 = (has: string) =>
      `Non hai accesso a Il Colle Finto ⛰ [B3]!\n\nRequisiti d'accesso per Il Colle Finto ⛰ [B3] (oggetti consumati all'arrivo)\n> Livello 3\nTi serve:\n> una pigna [B3]\n> un sasso [B2]\n${has}> Almeno un guardiano generato da [B2]`;
    await play('/vai colle', b3(''));
    expect(run.read('guardians')).toEqual({ B2: false });
    expect(run.read('trip', { to: 'B3', at })).toMatchObject({
      steps: [{}, { guardians_ok: false }],
    });
    const asked = await run.group('bob', '/vai colle');
    await run.group('LoreGameBot', b3('Hai già:\n'), { replyTo: asked });
    expect(run.read('guardians')).toEqual({ B2: true });
    expect(run.read('trip', { to: 'B3', at })).toMatchObject({
      steps: [{}, { guardians_ok: true }],
    });
    // An arrival where one is asked: it was made (none is consumed).
    await play('/vai colle', b3(''));
    const id = await run.group('carol', '/vai colle');
    await run.group('LoreGameBot', 'WOOSH! Sei arrivato alla Stagione Il Colle Finto ⛰ [B3]!', {
      replyTo: id,
    });
    expect(run.read('guardians')).toEqual({ B2: true });
    // How far alice can climb: B2 takes her stone, and B3 nothing now (carol's arrival consumed
    // none); no place known above it.
    expect(run.read('reach')).toMatchObject({
      player: { username: 'alice' },
      ladder: 'B',
      from: 'B1',
      path: ['B2', 'B3'],
      reached: { code: 'B3', step: 3 },
      next: null,
      top: true,
      unknown: null,
    });
    expect(run.read('reach', { player: 'dave' })).toMatchObject({ unknown: 'alignment' });
    // Kept until the state changes (MegaBotTron1999's D227): asked again of the same state, the
    // walk is not made again, and each caller gets its own copy of the answer.
    const walked = walks.n;
    const kept = run.read('reach');
    expect(run.read('reach')).toEqual(kept);
    expect(run.read('reach')).not.toBe(kept);
    expect(walks.n).toBe(walked);
    // A change of the state (her stone listed gone) is a new walk, once.
    await play('/zaino', 'alice, hai:\n> una pigna [B3] x1');
    expect(run.read('reach')).toMatchObject({ path: [], next: { code: 'B2' } });
    expect(run.read('reach')).toMatchObject({ path: [] });
    expect(walks.n).toBe(walked + 1);
    // A neutral place: open only while "Neutralizzato" lasts; and what N1 takes is not known.
    expect(run.read('trip', { to: 'N1', at })).toMatchObject({
      steps: [{ code: 'N1', neutral: true, neutral_ok: false, as_of: null }],
      ok: false,
    });
    await run.core.stop();
  });

  it('adds the places to a state kept before there were any (0.26.0)', async () => {
    const dir2 = path.join(dir, 'v10');
    const run = await bootState(dir2);
    await run.turn(gain('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.places;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 10 }));
    const again = await bootState(dir2);
    expect(again.read('places')).toEqual({});
    expect(again.read('held')).toEqual({ 'un sasso': 1 });
    await again.core.stop();
  });

  it('adds the guardians to the places kept before they were read (0.29.0)', async () => {
    const dir2 = path.join(dir, 'v12');
    const run = await bootState(dir2, { group: true });
    await run.group(
      'LoreGameBot',
      "Requisiti d'accesso per Il Prato Finto 🌾 [B2] (oggetti consumati all'arrivo)\n> Livello 2\n> un sasso [B2]"
    );
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.places.B2.guardians;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 11 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('places')).toMatchObject({ B2: { level: 2, guardians: [] } });
    await again.core.stop();
  });

  it('keeps the guardians made by place, not by player, folding in those kept (0.32.0)', async () => {
    const dir2 = path.join(dir, 'v13');
    const run = await bootState(dir2, { group: true });
    for (const who of ['bob', 'carol']) {
      const id = await run.group(who, '/vai prato');
      await run.group('LoreGameBot', 'WOOSH! Sei arrivato alla Stagione Il Prato Finto 🌾 [B2]!', {
        replyTo: id,
      });
    }
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.31.0 kept them: each player's, and none by place. Carol was told none made at B1 yet.
    delete kept.state.guardians;
    kept.state.players.bob.guardians = { B1: true };
    kept.state.players.carol.guardians = { B1: false, B2: false };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 12 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('guardians')).toEqual({ B1: true, B2: false });
    expect(again.read('player', { name: 'bob' })).not.toHaveProperty('guardians');
    await again.core.stop();
  });

  it('drops a timed hold on /accumulo kept from before (0.34.0)', async () => {
    const dir2 = path.join(dir, 'v14');
    const run = await bootState(dir2);
    await run.owner('/lore');
    await run.bot(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.32.0 kept them: a "not yet" for 3 hours, and the level gate for 6.
    kept.state.readiness.commands['/accumulo'] = {
      readyAt: T0 + 180 * MIN,
      why: 'it said too soon',
      unlocked: { at: T0 },
    };
    kept.state.readiness.holds.level = {
      until: T0 + 360 * MIN,
      why: 'under the level the bot asks',
      commands: ['/accumulo'],
    };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 13 }));
    const again = await bootState(dir2);
    expect(again.read('get', { path: 'readiness' })).toMatchObject({
      commands: { '/accumulo': { unlocked: { at: T0 } } },
      holds: {},
    });
    expect(again.read('get', { path: 'readiness.commands./accumulo' })).not.toHaveProperty(
      'readyAt'
    );
    await again.core.stop();
  });
});

describe('neutrality, as a ticket gives it and its end takes it', () => {
  it('adds 10 hours a ticket, takes the ticket, and puts the owner back in their ladder', async () => {
    const run = await bootState(path.join(dir, 'n1'), { group: true });
    await run.owner('/me');
    await run.bot(
      [
        '👤 alice',
        '',
        '👥 Nessuna azienda',
        '',
        'Livello 2 (60 ⚔️)',
        '▓░░░░░░░░░ 10.90%',
        '',
        'Il Bene 😇',
        'Episodio 70',
        '0 ₭',
        '',
        'Armatura 🛡 - (vuoto)',
        'Amuleto 🩺 - (vuoto)',
        'Arma 🗡 - (vuoto)',
        '',
        '',
        'Attualmente in Il Bosco Inventato ⛅️ [B1]',
      ].join('\n')
    );
    await run.owner('/zaino');
    await run.bot('alice, hai:\n> un biglietto neutralizzante 🎫 [X] [usabile] x2', {
      buttons: [],
    });
    const TICKET =
      'alice, prendi il biglietto ma ti sbriciola in mano! Aspetta, ti sta succedendo qualcosa di strano... perché hai perso colore?';
    const t0 = run.clock.now();
    await run.owner('/usa neutralizzante');
    await run.bot(TICKET);
    await run.owner('/usa neutralizzante');
    await run.bot(TICKET);
    expect(run.of('loregame.neutral')).toMatchObject([
      { player: { username: 'alice' }, owner: true, kind: 'neutralized' },
      { player: { username: 'alice' }, owner: true, kind: 'neutralized' },
    ]);
    // Two tickets: 20 hours, exactly; both gone.
    expect(run.read('stat', { stat: 'effects' })).toMatchObject({
      value: [{ name: 'Neutralizzato', until: new Date(t0 + 20 * 3_600_000).toISOString() }],
      exact: true,
    });
    expect(
      run.read('get', { path: 'inventory.items.un biglietto neutralizzante 🎫' })
    ).toMatchObject({ qty: 0, exact: true });
    await run.owner('/vai limbo');
    await run.bot('WOOSH! Sei arrivato alla Stagione Il Limbo Inventato 🕑 [N1]!');
    // Its end, told in private: the effect gone, and back in the good's ladder, not exactly.
    await run.bot('[N] Hai ripreso colore e sei stato buttato fuori dalla neutralità!');
    expect(run.read('stat', { stat: 'effects' })).toMatchObject({ value: [], exact: true });
    expect(run.read('stat', { stat: 'location' })).toMatchObject({
      value: { code: 'B1' },
      exact: false,
    });
    await run.core.stop();
  });

  it('keeps another player’s ticket, and moves none whose place is not neutral', async () => {
    const run = await bootState(path.join(dir, 'n2'), { group: true });
    await run.group(
      'LoreGameBot',
      'bob, prendi il biglietto ma ti sbriciola in mano! Aspetta, ti sta succedendo qualcosa di strano... perché hai perso colore?'
    );
    expect(run.of('loregame.neutral')).toMatchObject([
      { player: { username: 'bob' }, owner: false, kind: 'neutralized' },
    ]);
    expect(run.read('player', { name: 'bob' })).not.toBeNull();
    // The end, in the group, is no one's; in private, the owner's, who is not in a neutral place.
    await run.group(
      'LoreGameBot',
      '[N] Hai ripreso colore e sei stato buttato fuori dalla neutralità!'
    );
    expect(run.of('loregame.neutral')).toHaveLength(1);
    await run.owner('/me');
    await run.bot(
      [
        '👤 alice',
        '',
        '👥 Nessuna azienda',
        '',
        'Livello 2 (60 ⚔️)',
        '▓░░░░░░░░░ 10.90%',
        '',
        'Il Male 👿',
        'Episodio 70',
        '0 ₭',
        '',
        'Armatura 🛡 - (vuoto)',
        'Amuleto 🩺 - (vuoto)',
        'Arma 🗡 - (vuoto)',
        '',
        '',
        'Attualmente in L’Inferno [M1]',
      ].join('\n')
    );
    await run.bot('[N] Hai ripreso colore e sei stato buttato fuori dalla neutralità!');
    expect(run.read('stat', { stat: 'location' })).toMatchObject({
      value: { code: 'M1' },
      exact: true,
    });
    await run.core.stop();
  });
});

describe("each player's high-water mark (#18)", () => {
  it("keeps the highest step seen since the season's start a history gives", async () => {
    const d = path.join(dir, 'season');
    startAt(d, '2026-11-06T00:00:00.000Z');
    const run = await bootState(d, { group: true });
    expect(run.read('get', { path: 'season' })).toEqual({
      since: '2026-11-06T00:00:00.000Z',
      stale: false,
    });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]').replace('[B1]\n', '[B3]\n'), {
      replyTo: bobs,
    });
    expect(run.read('get', { path: 'players.bob.high_water' })).toEqual({
      step: 3,
      code: 'B3',
      as_of: new Date(run.clock.now()).toISOString(),
    });
    // A rise is a change of the players' section.
    expect(run.of('loregame-state.changed').at(-1)).toMatchObject({
      sections: expect.arrayContaining(['players']) as unknown,
    });
    await run.core.stop();
    // A history from a later reset moves the start past it: the sighting before it dropped, bob
    // never seen; one from an earlier reset never moves it back (#28).
    startAt(d, '2026-11-07T00:00:00.000Z');
    const later = await bootState(d, { group: true });
    expect(later.read('get', { path: 'players.bob' })).toBeUndefined();
    await later.core.stop();
    startAt(d, '2026-11-06T00:00:00.000Z');
    const back = await bootState(d, { group: true });
    expect(back.read('get', { path: 'season' })).toEqual({
      since: '2026-11-07T00:00:00.000Z',
      stale: false,
    });
    expect(back.read('get', { path: 'players.bob' })).toBeUndefined();
    await back.core.stop();
  });
});

describe("a sighting before the season's start (#25)", () => {
  const H = 60 * MIN;
  const iso = (t: number) => new Date(t).toISOString();
  const start = iso(T0 + H);
  /** Bob's turn at B3, now. */
  const atB3 = async (run: Awaited<ReturnType<typeof bootState>>): Promise<void> => {
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]').replace('[B1]\n', '[B3]\n'), {
      replyTo: bobs,
    });
  };

  it('is never merged into a step seen this season, when the whole log is read again', async () => {
    const d = path.join(dir, 'season-rebuild');
    const run = await bootState(d, { group: true });
    // B3 before the start, then twice after it.
    await atB3(run);
    run.clock.advance(2 * H);
    await atB3(run);
    run.clock.advance(H);
    await atB3(run);
    await run.core.stop();
    // A history from the reset: the state rebuilt from the whole log, the start known first.
    startAt(d, start);
    const again = await bootState(d, { group: true, at: T0 + 4 * H });
    expect(again.read('get', { path: 'players.bob.steps_seen' })).toEqual({
      B3: { first: iso(T0 + 2 * H), last: iso(T0 + 3 * H) },
    });
    expect(again.read('mark', { name: 'bob', at: iso(T0 + 90 * MIN) })).toBeNull();
    await again.core.stop();
  });

  it('kept by 0.62.1 across the start, is kept from its last sighting', async () => {
    const d = path.join(dir, 'season-062');
    startAt(d, start);
    const run = await bootState(d, { group: true });
    run.clock.advance(2 * H);
    await atB3(run);
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    // As 0.62.1 kept it: a B5 seen before the start and again since, merged; a B1 before it alone.
    kept.state.players.bob.steps_seen = {
      ...kept.state.players.bob.steps_seen,
      B5: { first: iso(T0 - H), last: iso(T0 + 2 * H) },
      B1: { first: iso(T0 - 2 * H), last: iso(T0 - 2 * H) },
    };
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 16 }));
    const migrated = await bootState(d, { group: true });
    expect(migrated.read('get', { path: 'players.bob.steps_seen' })).toEqual({
      B3: { first: iso(T0 + 2 * H), last: iso(T0 + 2 * H) },
      B5: { first: iso(T0 + 2 * H), last: iso(T0 + 2 * H) },
    });
    expect(migrated.read('get', { path: 'players.bob.high_water' })).toMatchObject({
      code: 'B5',
    });
    await migrated.core.stop();
  });
});

describe('the steps seen, kept by 0.57 by when last (#19)', () => {
  it('are first seen when last, as far as it knows', async () => {
    const d = path.join(dir, 'steps-057');
    const run = await bootState(d, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    const when = kept.state.players.bob.steps_seen.B1.last;
    kept.state.players.bob.steps_seen = { B1: when };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 19 }));
    const migrated = await bootState(d, { group: true });
    expect(migrated.read('get', { path: 'players.bob.steps_seen' })).toEqual({
      B1: { first: when, last: when },
    });
    await migrated.core.stop();
  });
});

describe('people, kept by 0.66 by both an id and a username (#17)', () => {
  it('are kept by reference after the migration to 0.67.0, and identified by the directory', async () => {
    const dir2 = path.join(dir, 'by-name');
    const run = await bootState(dir2, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: bobs });
    const carols = await run.group('carol', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: carols });
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.66 kept it: the owner by both, each player with their `name`, Carol by her id.
    kept.state.owner = { as_of: null, name: 'alice', id: OWNER_ID, flow: null };
    kept.state.players.bob.name = 'bob';
    kept.state.players['3000'] = { ...kept.state.players.carol, name: 'carol' };
    delete kept.state.players.carol;
    kept.state.discoveries.items['un sasso'].by = { id: null, name: 'Carol' };
    kept.state.discoveries.items['una pigna'].by = { id: null, name: 'bob' };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    // Back before 0.67.0's migration, which runs again.
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 12 }));
    const migrated = await bootState(dir2, { group: true, ids: true });
    expect(migrated.read('get', { path: 'owner.player' })).toEqual({ id: OWNER_ID });
    expect(migrated.read('get', { path: 'players.bob' })).toMatchObject({ turns: 1 });
    expect(migrated.read('get', { path: 'players.bob' })).not.toHaveProperty('name');
    // The username the state knew the id of, by it; one it did not, alone.
    expect(migrated.read('discoveries', {})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'una pigna', by: { username: 'bob' } }),
        expect.objectContaining({ name: 'un sasso', by: { id: '3000' } }),
      ])
    );
    // Bob seen with his id: everything kept by his username moved to it.
    const again = await migrated.group('bob', '/lore', { senderId: '2000' });
    await migrated.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: again });
    expect(migrated.read('get', { path: 'players' })).toEqual({
      '2000': expect.objectContaining({ turns: 2 }) as unknown,
      '3000': expect.objectContaining({ turns: 1 }) as unknown,
    });
    expect(migrated.read('discovery', { kind: 'item', name: 'una pigna' })).toMatchObject({
      by: { id: '2000' },
    });
    // Asked by his username: the directory's id for it, at query time.
    expect(migrated.read('player', { name: 'BOB' })).toMatchObject({ turns: 2 });
    expect(migrated.read('discoveries', { player: 'bob' })).toMatchObject([{ name: 'una pigna' }]);
    await migrated.core.stop();
  });
});

describe('people, by their stable id (#17)', () => {
  it('keys players by id, moves one first named alone to it, and follows a rename', async () => {
    const run = await bootState(path.join(dir, 'ids'), { group: true, ids: true });
    const players = () => Object.keys(run.read('get', { path: 'players' }) as object);
    // Bob plays: his turn names him by his id and his username.
    const bobs = await run.group('bob', '/lore', { senderId: '2000' });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: bobs });
    expect(run.of('loregame.playerTurn').at(-1)).toMatchObject({
      player: { id: '2000' },
    });
    expect(run.read('get', { path: 'players.2000' })).toMatchObject({ turns: 1 });
    expect(run.read('get', { path: 'players.2000' })).not.toHaveProperty('name');
    // The owner gives Carol, never seen, a stone: she is kept by her username alone until she is
    // seen.
    await run.group('alice', '/dai carol sasso', { own: true, senderId: OWNER_ID });
    await run.group('LoreGameBot', 'Hai inviato 1x un sasso [B1] a carol!');
    expect(run.of('loregame.gift').at(-1)).toMatchObject({
      player: { id: OWNER_ID },
      to: { username: 'carol' },
    });
    expect(players()).toEqual(expect.arrayContaining(['2000', 'carol']));
    expect(run.read('get', { path: 'owner' })).toMatchObject({ player: { id: OWNER_ID } });
    // Carol plays: what was kept of her moves to her id, the stone too.
    const carols = await run.group('carol', '/lore', { senderId: '3000' });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: carols });
    expect(players()).not.toContain('carol');
    expect(run.read('get', { path: 'players.3000' })).toMatchObject({ turns: 1 });
    expect(run.read('inventory', { player: 'carol' })).toMatchObject({
      items: { 'un sasso': { qty: 1 } },
    });
    // Bob takes another username: kept under his id, found by the new one, not the old.
    await run.group('bobby', 'ciao a tutti', { senderId: '2000' });
    expect(run.of('loregame.renamed')).toMatchObject([
      { playerId: '2000', playerName: 'bobby', previousName: 'bob' },
    ]);
    expect(run.read('player', { name: 'bobby' })).toMatchObject({ turns: 1 });
    expect(run.read('player', { name: '2000' })).toMatchObject({ turns: 1 });
    expect(run.read('player', { name: 'bob' })).toBeNull();
    // Another takes the name Bob left: a new player, not Bob.
    const dave = await run.group('bob', '/lore', { senderId: '4000' });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: dave });
    expect(run.read('get', { path: 'players.4000' })).toMatchObject({ turns: 1 });
    expect(run.read('get', { path: 'players.2000' })).toMatchObject({ turns: 1 });
    expect(run.read('player', { name: 'bob' })).toMatchObject({ turns: 1 });
    await run.core.stop();
  });

  it("moves a ban and a day's purchases kept by name to the id, and keeps the id's if both", () => {
    // Pure: the state's reducer, on events as the parser publishes them.
    const at = Date.parse('2026-11-06T12:00:00Z');
    const ev = (type: string, extra: Record<string, unknown>, t = at) =>
      ({ type, t, chat: GROUP, owner: false, ...extra }) as never;
    let s = initialState();
    s = reduce(s, ev('loregame.ban', { player: { username: 'erin' }, until: at + 3_600_000 }));
    expect(Object.keys(s.bans)).toEqual(['erin']);
    s = reduce(s, ev('loregame.profile', { player: { username: 'erin' }, level: 3 }));
    // Her username identified as her id (the directory's, handed by the node).
    s = reduce(s, ev(IDENTIFIED_EVENT, { id: '5000', username: 'Erin' }));
    s = reduce(
      s,
      ev('loregame.playerTurn', {
        player: { id: '5000' },
        command: '/lore',
        outcome: { kind: 'nothing', bot: 'LoreGameBot', reason: 'lost' },
        message: '1',
        answer: '2',
      })
    );
    expect(Object.keys(s.bans)).toEqual(['5000']);
    expect(Object.keys(s.players)).toEqual(['5000']);
    expect(s.players['5000']).not.toHaveProperty('name');
    // A username-keyed entry for one already kept by id: the id's wins.
    const both = {
      ...s,
      players: { ...s.players, frank: { ...initialPlayer('x'), turns: 9 } },
    };
    const linked = reduce(
      { ...both, players: { ...both.players, '6000': initialPlayer('x') } },
      ev(IDENTIFIED_EVENT, { id: '6000', username: 'frank' })
    );
    expect(Object.keys(linked.players).sort()).toEqual(['5000', '6000']);
    expect(linked.players['6000']?.turns).toBe(0);
  });
});

describe('gifts, as /give and /dai answer', () => {
  it('moves items and coins from the giver to the receiver, each player’s', async () => {
    const run = await bootState(path.join(dir, 'g1'), { group: true });
    await run.owner('/me');
    await run.bot(
      [
        '👤 alice',
        '',
        '👥 Nessuna azienda',
        '',
        'Livello 4 (500 ⚔️)',
        '▓░░░░░░░░░ 6.20%',
        '',
        'Il Bene 😇',
        'Episodio 100',
        '50 ₭',
        '',
        'Armatura 🛡 - (vuoto)',
        'Amuleto 🩺 - (vuoto)',
        'Arma 🗡 - (vuoto)',
        '',
        '',
        'Attualmente in Altrove [M1]',
      ].join('\n')
    );
    const listing = await run.group('alice', '/zaino', { own: true });
    await run.group('LoreGameBot', 'alice, hai:\n> un sasso [B1] x3', {
      replyTo: listing,
      buttons: [['🔒', '🔒']],
    });
    // The owner's gift, in the group: the answer is a message of its own.
    await run.group('alice', '/dai bob sasso', { own: true });
    await run.group('LoreGameBot', 'Hai inviato 2x un sasso [B1] a @BOB!');
    expect(run.of('loregame.gift')).toMatchObject([
      {
        player: { username: 'alice' },
        owner: true,
        kind: 'item',
        to: { username: 'BOB' },
        toOwner: false,
        qty: 2,
      },
    ]);
    expect(run.read('get', { path: 'inventory.items.un sasso' })).toMatchObject({
      qty: 1,
      exact: true,
    });
    expect(run.read('inventory', { player: 'BOB' })).toMatchObject({
      items: { 'un sasso': { qty: 2, exact: false, via: 'gift' } },
    });
    // Bob, known by his username, gives the owner coins: theirs rise, exactly.
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: bobs });
    await run.group('bob', '/give alice 20');
    await run.group('LoreGameBot', 'Hai inviato 20 monete a alice!');
    expect(run.of('loregame.gift').at(-1)).toMatchObject({
      player: { username: 'bob' },
      toOwner: true,
      coins: 20,
    });
    expect(run.read('stat', { stat: 'coins' })).toMatchObject({ value: 70, exact: true });
    expect(run.read('holders', { item: 'un sasso' })).toEqual([
      // Bob, first named BOB by the giver: kept by that username alone, no id known.
      { player: { username: 'BOB' }, qty: 2, exact: false },
      { player: { username: 'alice' }, qty: 1, exact: true },
    ]);
    await run.core.stop();
  });

  it("reads the owner's gift from the group's answer when the account heard it first (#16)", async () => {
    const run = await bootState(path.join(dir, 'g4'), { group: true });
    const t = run.clock.now();
    // The answer (#5001) reaches the account before the owner's own command (#5000), as live.
    run.account.hear({
      chat: GROUP,
      senderUsername: 'LoreGameBot',
      text: '[N] Hai inviato 1x un sasso [B1] a @bob!',
      time: t,
      id: '5001',
    });
    run.account.hear({
      chat: GROUP,
      senderUsername: 'alice',
      own: true,
      text: '/dai@LoreGameBot @bob 1 sasso',
      time: t,
      id: '5000',
    });
    await run.settle();
    run.clock.advance(1000);
    await run.bot('[N] Hai inviato 1x un sasso [B1] a @bob!');
    expect(run.of('loregame.gift')).toHaveLength(1);
    expect(run.of('loregame.gift')[0]).toMatchObject({
      chat: GROUP,
      answer: '5001',
      player: { username: 'alice' },
      owner: true,
      to: { username: 'bob' },
      t,
    });
    // The owner's /accumulo heard after its answer: paired, the owner's readiness told.
    run.account.hear({
      chat: GROUP,
      senderUsername: 'LoreGameBot',
      text: 'Accumulo non ancora sufficiente!\n\nIl tuo accumulo: 7/20',
      time: t + 5000,
      id: '5003',
    });
    run.account.hear({
      chat: GROUP,
      senderUsername: 'alice',
      own: true,
      text: '/acc',
      time: t + 5000,
      id: '5002',
    });
    await run.settle();
    expect(run.of('loregame.accumulo')).toMatchObject([
      { chat: GROUP, result: 'short', count: 7, max: 20 },
    ]);
    await run.core.stop();
  });

  it("applies the owner's gift once, its answer in the group and its echo in private", async () => {
    const run = await bootState(path.join(dir, 'g2'), { group: true });
    await run.owner('/me');
    const listing = await run.group('alice', '/zaino', { own: true });
    await run.group('LoreGameBot', 'alice, hai:\n> un sasso [B1] x3', {
      replyTo: listing,
      buttons: [['🔒', '🔒']],
    });
    await run.group('alice', '/dai bob sasso', { own: true });
    const answered = await run.group('LoreGameBot', '[N] Hai inviato 1x un sasso [B1] a bob!');
    run.clock.advance(2000);
    await run.bot('[N] Hai inviato 1x un sasso [B1] a bob!');
    // Bob's gift to the owner: its answer in the group, then the owner's notice in private.
    await run.group('bob', '/dai alice pigna');
    await run.group('LoreGameBot', '[N] Hai inviato 1x una pigna [B1] a alice!');
    await run.bot('[N] Hai ricevuto 1x una pigna [B1] da bob!');
    // Carol pays Bob, replying to his message: coins move between two other players.
    const bobSays = await run.group('bob', 'ciao');
    await run.group('carol', '/paga 6', { replyTo: bobSays });
    await run.group('LoreGameBot', '[N] Hai inviato 6 monete a bob!');
    expect(run.of('loregame.gift').at(-1)).toMatchObject({
      player: { username: 'carol' },
      kind: 'coins',
      coins: 6,
      to: { username: 'bob' },
    });
    // Carol's, played in private: the notice alone.
    await run.bot('[N] Hai ricevuto 3x una pigna [B1] da carol!');
    expect(run.of('loregame.gift')).toHaveLength(4);
    expect(run.of('loregame.gift')[0]).toMatchObject({ chat: '-1001', answer: answered });
    expect(run.read('inventory', { player: 'bob' })).toMatchObject({
      items: { 'un sasso': { qty: 1 } },
    });
    expect(run.read('get', { path: 'inventory.items' })).toMatchObject({
      'un sasso': { qty: 2, exact: true },
      'una pigna': { qty: 4, exact: true },
    });
    await run.core.stop();
  });
});

describe('the market, every company’s and every player’s (§5.11)', () => {
  // Invented companies and players; the bot's own words are the game's.
  const UPDATE = (pinco: number, change: string) =>
    `📈 Mercato Fazionario 📉 aggiornato!\n\n${change.startsWith('-') ? '↘' : change === '0' ? '→' : '↗'} Pinco Spa 🍕: ${pinco} (${change}, ${change}.00%)\n→ Tizio Srl: 50 (0, 0.00%)`;
  const PROFILE = (player: string, coins: number) =>
    [
      `👤 ${player}`,
      '',
      '👥 Pinco Spa',
      '',
      'Livello 4 (500 ⚔️)',
      '▓░░░░░░░░░ 6.20%',
      '',
      'Il Bene 😇',
      'Episodio 100',
      '0 Ricette completate',
      `${coins} ₭`,
      '',
      'Armatura 🛡 - (vuoto)',
      'Amuleto 🩺 - (vuoto)',
      'Arma 🗡 - (vuoto)',
    ].join('\n');

  it('keeps each company’s value and series, its updates’ schedule, and every player’s investments', async () => {
    const run = await bootState(path.join(dir, 'market'), { group: true });
    const HOUR = 60 * MIN;
    // Four updates of the bot's own, six hours apart: the interval learned.
    for (const [i, v] of [100, 104, 102, 108].entries()) {
      if (i > 0) run.clock.advance(6 * HOUR);
      await run.group('LoreGameBot', UPDATE(v, i === 0 ? '0' : '+2'));
    }
    // One its developer forces out of turn, then the next on schedule, two later: one missed.
    run.clock.advance(HOUR);
    await run.group('carol', '/aggiornaborsa');
    await run.group('LoreGameBot', UPDATE(110, '+2'));
    run.clock.advance(11 * HOUR);
    await run.group('LoreGameBot', UPDATE(97, '-13'));
    const market = run.read('market') as {
      companies: Record<string, { name: string; value: number; via: string; direction: string }>;
      schedule: { period_min: number; missed: string[]; next: string };
    };
    // Each company by an id of its own, its name as the market writes it.
    expect(Object.keys(market.companies)).toEqual(['pinco-spa', 'tizio-srl']);
    expect(market.companies['pinco-spa']).toMatchObject({
      name: 'Pinco Spa 🍕',
      value: 97,
      via: 'update',
      direction: 'down',
    });
    expect(market.schedule.period_min).toBe(360);
    expect(market.schedule.missed).toEqual([new Date(T0 + 24 * HOUR).toISOString()]);
    expect(market.schedule.next).toBe(new Date(T0 + 36 * HOUR).toISOString());
    const history = run.read('marketHistory', { company: 'Pinco Spa 🍕' }) as Record<
      string,
      { name: string; gone: string | null; points: { value: number; via: string }[] }
    >;
    expect(history['pinco-spa']).toMatchObject({ name: 'Pinco Spa 🍕', gone: null });
    expect(history['pinco-spa']?.points.map((p) => [p.value, p.via])).toEqual([
      [100, 'update'],
      [104, 'update'],
      [102, 'update'],
      [108, 'update'],
      [110, 'forced'],
      [97, 'update'],
    ]);
    expect(Object.keys(run.read('marketHistory') as object)).toEqual(['pinco-spa', 'tizio-srl']);
    expect(run.of('loregame-state.marketUpdated').map((e) => e['via'])).toEqual([
      'update',
      'update',
      'update',
      'update',
      'forced',
      'update',
    ]);
    // bob, known by a profile with his coins: his investment, and his market listed to him.
    await run.group('LoreGameBot', PROFILE('bob', 300));
    await run.group('bob', '/punta 100 pinco');
    await run.group(
      'LoreGameBot',
      'Hai puntato 100 ₭ su Pinco Spa 🍕.\nTotale investito: 100 ₭ al valore iniziale 97.\nTi rimangono 200 ₭.'
    );
    run.clock.advance(MIN);
    await run.group('bob', '/borsa');
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉\n\n↗ Pinco Spa 🍕: 99 (+2, +2.06%)\n→ Tizio Srl: 50 (0, 0.00%)\n\nI tuoi investimenti\n> Pinco Spa 🍕: 100 ₭ investiti, valore 102 ₭ (+2.06%)\n\nTotale investito: 100 ₭\nValore attuale: 102 ₭ (+2.06%)'
    );
    expect(run.read('investments', { player: 'bob' })).toEqual({
      'pinco-spa': {
        company: 'Pinco Spa 🍕',
        invested: 100,
        entry: 97,
        value: 102,
        now: 102,
        as_of: new Date(run.clock.now()).toISOString(),
      },
    });
    expect(run.read('stat', { player: 'bob', stat: 'coins' })).toMatchObject({
      value: 200,
      exact: true,
    });
    // The listing's value is a point of its own; it announces no update.
    expect(
      (
        run.read('marketHistory', { company: 'pinco-spa' }) as Record<
          string,
          { points: { via: string }[] }
        >
      )['pinco-spa']?.points.at(-1)
    ).toMatchObject({ value: 99, via: 'listing' });
    expect(run.of('loregame-state.marketUpdated')).toHaveLength(6);
    // A part withdrawn, then all of it.
    await run.group('bob', '/riscuoti 40 pinco');
    await run.group(
      'LoreGameBot',
      'Hai riscosso 40 ₭ da Pinco Spa 🍕.\nIncasso: 41 ₭ (+2.06%).\nValore rimasto: 61 ₭.'
    );
    expect(run.read('investments', { player: 'bob' })).toMatchObject({
      'pinco-spa': { invested: 60, entry: 97, value: 61 },
    });
    await run.group('bob', '/ritira');
    await run.group(
      'LoreGameBot',
      'Hai riscosso tutti gli investimenti dal 📈 Mercato Fazionario 📉.\n\n> Pinco Spa 🍕: 60 ₭ investiti, incasso 61 ₭\n\nTotale ritirato: 60 ₭\nIncasso totale: 61 ₭ (+1.67%)'
    );
    expect(run.read('investments', { player: 'bob' })).toEqual({});
    expect(run.read('stat', { player: 'bob', stat: 'coins' })).toMatchObject({ value: 302 });
    // A company's page, as it names it; and an answer no one waits for is no one's.
    await run.group(
      'LoreGameBot',
      'Azienda Pinco Spa (1/20)\n\n👑 bob\n\n⚔️ 500\n\n👥 1 membri\n\n- 😇 bob [L4] (500 ⚔️)\n\n📈 Valore: 99'
    );
    // Its page names it without its emoji: the company whose letters it has.
    expect(run.read('get', { path: 'market.companies' })).toMatchObject({
      'pinco-spa': {
        name: 'Pinco Spa 🍕',
        page: {
          leader: { username: 'bob' },
          members: [{ player: { username: 'bob' }, faction: '😇' }],
          value: 99,
        },
      },
    });
    await run.group(
      'LoreGameBot',
      'Hai puntato 5 ₭ su Tizio Srl.\nTotale investito: 5 ₭ al valore iniziale 50.\nTi rimangono 0 ₭.'
    );
    expect(run.of('loregame.invest')).toHaveLength(1);
    expect(run.read('investments', { player: 'nobody' })).toBeNull();
    // Renamed by its leader, and Tizio Srl no longer quoted: the same company, and one gone.
    run.clock.advance(HOUR);
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉 aggiornato!\n\n↗ Pinco Spa 🍕🎉: 101 (+2, +2.02%)'
    );
    expect(run.read('get', { path: 'market.companies' })).toMatchObject({
      'pinco-spa': {
        name: 'Pinco Spa 🍕🎉',
        names: [{ name: 'Pinco Spa 🍕' }, { name: 'Pinco Spa 🍕🎉' }],
      },
    });
    expect(Object.keys(run.read('get', { path: 'market.companies' }) as object)).toEqual([
      'pinco-spa',
    ]);
    expect(run.read('get', { path: 'market_history.gone' })).toMatchObject({
      'tizio-srl': { name: 'Tizio Srl', gone: new Date(run.clock.now()).toISOString() },
    });
    expect(run.of('loregame-state.marketUpdated').at(-1)).toMatchObject({
      quotes: [{ id: 'pinco-spa', company: 'Pinco Spa 🍕🎉', value: 101 }],
      gone: [{ id: 'tizio-srl', company: 'Tizio Srl' }],
    });
    // Its history whole under its id, by any of its names; a company that takes a name gone is new.
    expect(
      (
        run.read('marketHistory', { company: 'Pinco Spa 🍕' }) as Record<
          string,
          { points: unknown[] }
        >
      )['pinco-spa']?.points
    ).toHaveLength(8);
    run.clock.advance(HOUR);
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉 aggiornato!\n\n→ Pinco Spa 🍕🎉: 101 (0, 0.00%)\n→ Tizio Srl: 100 (0, 0.00%)'
    );
    // Gone an hour, quoted again: back, its history with it.
    expect(Object.keys(run.read('get', { path: 'market.companies' }) as object)).toEqual([
      'pinco-spa',
      'tizio-srl',
    ]);
    expect(
      (run.read('marketHistory') as Record<string, { points: { value: number }[] }>)[
        'tizio-srl'
      ]?.points.map((p) => p.value)
    ).toEqual([50, 50, 50, 50, 50, 50, 100]);
    // Gone, its history out of the series, until it is forgotten two weeks after its newest value;
    // a company that takes its name then is another.
    run.clock.advance(HOUR);
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉 aggiornato!\n\n→ Pinco Spa 🍕🎉: 101 (0, 0.00%)'
    );
    expect(Object.keys(run.read('marketHistory') as object)).toEqual(['pinco-spa']);
    expect(Object.keys(run.read('marketHistory', { gone: true }) as object)).toEqual([
      'pinco-spa',
      'tizio-srl',
    ]);
    run.clock.advance(15 * 24 * HOUR);
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉 aggiornato!\n\n→ Pinco Spa 🍕🎉: 101 (0, 0.00%)'
    );
    expect(run.read('get', { path: 'market_history.gone' })).toEqual({});
    run.clock.advance(HOUR);
    await run.group(
      'LoreGameBot',
      '📈 Mercato Fazionario 📉 aggiornato!\n\n→ Pinco Spa 🍕🎉: 101 (0, 0.00%)\n→ Tizio Srl: 7 (0, 0.00%)'
    );
    expect(Object.keys(run.read('get', { path: 'market.companies' }) as object)).toEqual([
      'pinco-spa',
      'tizio-srl',
    ]);
    expect(
      (run.read('marketHistory') as Record<string, { points: unknown[] }>)['tizio-srl']?.points
    ).toHaveLength(1);
    await run.core.stop();
  });

  it('keeps history played back, and announces none of it; an empty market quotes nothing', async () => {
    const run = await bootState(path.join(dir, 'market-back'), { group: true });
    await run.bot(UPDATE(100, '0'), { playback: true });
    await run.bot('📈 Mercato Fazionario 📉\n\nNessuna azienda quotata.');
    // The market, quoting none: every company there was is gone.
    expect(run.of('loregame.market')).toMatchObject([
      { playback: true, via: 'update' },
      { via: 'listing', quotes: [] },
    ]);
    expect(run.read('market')).toMatchObject({ companies: {} });
    expect(run.read('marketHistory')).toEqual({});
    expect(run.read('marketHistory', { gone: true })).toMatchObject({
      'pinco-spa': { gone: expect.any(String) as unknown, points: [{ value: 100 }] },
    });
    expect(run.of('loregame-state.marketUpdated')).toEqual([]);
    // The owner's market, in private: theirs, though no command was heard.
    await run.bot(
      '📈 Mercato Fazionario 📉\n\n→ Tizio Srl: 50 (0, 0.00%)\n\nNon hai investimenti attivi.'
    );
    expect(run.of('loregame.investments')).toMatchObject([{ owner: true, positions: [] }]);
    await run.core.stop();
  });

  it('keeps a company gone with its history, forgotten two weeks after its newest value (0.37.0)', async () => {
    const dir2 = path.join(dir, 'v17');
    const run = await bootState(dir2, { group: true });
    await run.group('LoreGameBot', UPDATE(100, '0'));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.36.0 kept it: the series of those gone among the others', their entries without it.
    const point = (t: string) => ({ t, value: 1, change: 0, pct: 0, via: 'update' });
    const company = { names: [], quote: null, page: null, as_of: '2026-11-01T00:00:00.000Z' };
    const recent = new Date(T0 - 24 * 60 * MIN).toISOString();
    kept.state.market_history.series['old-co'] = [point('2026-09-01T00:00:00.000Z')];
    kept.state.market_history.series['new-co'] = [point(recent)];
    kept.state.market_history.gone = {
      'old-co': { ...company, name: 'Old Co', gone: '2026-09-02T00:00:00.000Z' },
      'new-co': { ...company, name: 'New Co', gone: recent },
    };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 16 }));
    const again = await bootState(dir2, { group: true });
    expect(Object.keys(again.read('marketHistory') as object)).toEqual(['pinco-spa', 'tizio-srl']);
    expect(again.read('get', { path: 'market_history.gone' })).toEqual({
      'new-co': { ...company, name: 'New Co', gone: recent, points: [point(recent)] },
    });
    await again.core.stop();
  });

  it('takes the market and the investments from a seed, and keeps them by company id (0.35.0, 0.36.0)', async () => {
    const dir2 = path.join(dir, 'v15');
    const run = await bootState(dir2, { group: true });
    await run.group('LoreGameBot', PROFILE('bob', 10));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.34.0 kept it: no market, no companies, no investments.
    delete kept.state.market;
    delete kept.state.companies;
    delete kept.state.players.bob.investments;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const point = { t: '2026-05-18T16:00:00.000Z', value: 100, change: 0, pct: 0, via: 'update' };
    fs.writeFileSync(
      path.join(docs, 'market-seed.json'),
      JSON.stringify({
        market: {
          as_of: point.t,
          quotes: {
            'Pinco Spa 🍕': {
              value: 100,
              change: 0,
              pct: 0,
              direction: 'flat',
              via: 'update',
              as_of: point.t,
            },
          },
          series: { 'Pinco Spa 🍕': [point] },
          schedule: { last: point.t, period_min: null, gaps_min: [], missed: [], pending: null },
        },
        companies: {},
        players: {
          bob: {
            investments: {
              'Pinco Spa 🍕': { invested: 10, entry: 100, value: 10, as_of: point.t },
            },
          },
          carol: { investments: {} },
        },
      })
    );
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 14 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('marketHistory')).toEqual({
      'pinco-spa': { name: 'Pinco Spa 🍕', gone: null, points: [point] },
    });
    expect(again.read('investments', { player: 'bob' })).toMatchObject({
      'pinco-spa': { company: 'Pinco Spa 🍕', invested: 10, now: 10 },
    });
    expect(again.read('get', { path: 'companies' })).toBeUndefined();
    expect(again.read('investments', { player: 'carol' })).toEqual({});
    expect(again.read('stat', { player: 'bob', stat: 'coins' })).toMatchObject({ value: 10 });
    await again.core.stop();
  });
});

describe('the shop, the same for every player (§5.12)', () => {
  // Invented items; the bot's own words are the game's.
  const SHOP = (player: string, ...items: string[]) =>
    [`${player}, oggi nel negozio:`, ...items].join('\n');
  const PIGNA = '- 🛒 una pigna [B1] 200₭';
  const MESTOLO = '- 🛒 un mestolo [M4] [equipaggiabile 🗡] 1.000₭';
  const GENERATORE = '- 🛒 un generatore di oggetti [X] [generatore] 100₭';
  const HOUR = 60 * MIN;
  /** The shop, as the state answers it at the clock's time. */
  const shopNow = (run: Awaited<ReturnType<typeof bootState>>, player?: string): Shop =>
    run.read('shop', {
      at: new Date(run.clock.now()).toISOString(),
      ...(player === undefined ? {} : { player }),
    }) as Shop;
  type Shop = {
    day: string | null;
    today: boolean;
    sagra: string | null;
    items: { item: string; price: number; bought: boolean | null }[];
  };

  it('is ready to list again at midnight in Rome, whoever listed it last (#12)', async () => {
    const run = await bootState(path.join(dir, 'shop-ready'), { group: true });
    // Nothing listed yet: ready.
    expect(run.ready()['/negozio']).toMatchObject({ ready: true });
    // bob's listing, in the group (13:00 in Rome): the owner's would tell nothing new until midnight.
    const asked = await run.group('bob', '/negozio');
    await run.group('LoreGameBot', SHOP('bob', PIGNA), { replyTo: asked });
    const midnight = Date.parse('2026-11-06T23:00:00Z');
    expect(run.ready()['/negozio']).toEqual({
      ready: false,
      until: midnight,
      why: 'waits for its reset',
    });
    // Midnight: ready, since then.
    run.clock.advance(midnight - run.clock.now());
    expect(run.ready()['/negozio']).toMatchObject({ ready: true, since: midnight });
    // The owner's own, by its alias, in private: held until the next midnight.
    run.clock.advance(20 * MIN);
    await run.owner('/shop');
    await run.bot(SHOP('alice', MESTOLO));
    expect(run.ready()['/negozio']).toMatchObject({
      ready: false,
      until: midnight + 24 * HOUR,
      sent: { byHand: true },
    });
    await run.core.stop();
  });

  it('keeps the day’s items, each player’s purchases apart, and announces a new day’s', async () => {
    const run = await bootState(path.join(dir, 'shop'), { group: true });
    // Nothing known yet.
    expect(shopNow(run)).toEqual({ day: null, sagra: null, as_of: null, today: false, items: [] });
    // bob asks in the group: the day's items (13:00 in Rome), none bought by alice as far as told.
    const asked = await run.group('bob', '/negozio');
    await run.group('LoreGameBot', SHOP('bob', PIGNA, MESTOLO, GENERATORE), { replyTo: asked });
    expect(run.of('loregame.shop')).toMatchObject([
      { player: { username: 'bob' }, owner: false, sagra: null },
    ]);
    let shop = shopNow(run);
    expect(shop).toMatchObject({ day: '2026-11-06', today: true, sagra: null });
    expect(shop.items.map((i) => [i.item, i.price, i.bought])).toEqual([
      ['una pigna', 200, null],
      ['un mestolo', 1000, null],
      ['un generatore di oggetti', 100, null],
    ]);
    expect(shopNow(run, 'bob').items.map((i) => i.bought)).toEqual([false, false, false]);
    // alice's own, in private, the pigna bought: hers, and the same list, so nothing announced.
    run.clock.advance(HOUR);
    await run.owner('/shop');
    await run.bot(SHOP('alice', PIGNA.replace('🛒', '✅'), MESTOLO, GENERATORE));
    shop = shopNow(run);
    expect(shop.items.map((i) => i.bought)).toEqual([true, false, false]);
    expect(run.of('loregame-state.shopChanged')).toEqual([
      expect.objectContaining({
        day: '2026-11-06',
        new: ['una pigna', 'un mestolo', 'un generatore di oggetti'],
      }),
    ]);
    // After midnight in Rome: yesterday's is not today's, and no one's purchases are known.
    run.clock.advance(10 * HOUR);
    expect(shopNow(run).today).toBe(false);
    // A sagra day's, listed to carol, its button pressed (an edit): the pigna is not new.
    const SAGRA = [
      "carol, c'è la sagra della pigna!",
      '',
      'oggi nel negozio:',
      PIGNA,
      '- 🛒 un sasso [B2] 50₭',
    ].join('\n');
    const listing = await run.group('LoreGameBot', SAGRA);
    await run.edit(listing, 'carol, sei sicuro di voler comprare un sasso per 50 ₭?', {
      time: run.clock.now(),
    });
    await run.edit(listing, SAGRA.replace('🛒 un sasso', '✅ un sasso'), { time: run.clock.now() });
    shop = shopNow(run, 'carol');
    expect(shop).toMatchObject({ day: '2026-11-07', today: true, sagra: 'della pigna' });
    expect(shop.items.map((i) => [i.item, i.bought])).toEqual([
      ['una pigna', false],
      ['un sasso', true],
    ]);
    expect(shopNow(run).items.map((i) => i.bought)).toEqual([null, null]);
    expect(run.of('loregame-state.shopChanged').map((e) => e['new'])).toEqual([
      ['una pigna', 'un mestolo', 'un generatore di oggetti'],
      ['un sasso'],
    ]);
    expect(run.read('shopSeen')).toMatchObject({
      'una pigna': { first: '2026-11-06', last: '2026-11-07', days: 2 },
      'un sasso': { rarity: 'B2', first: '2026-11-07', days: 1 },
      'un generatore di oggetti': { tags: ['generatore'], last: '2026-11-06', days: 1 },
    });
    await run.core.stop();
  });

  it('reads a purchase from its listing’s edits: the item in, its price out of the coins', async () => {
    const run = await bootState(path.join(dir, 'purchase'), { group: true });
    const PROFILE = [
      '👤 bob',
      '',
      '👥 Nessuna azienda',
      '',
      'Livello 4 (500 ⚔️)',
      '▓░░░░░░░░░ 6.20%',
      '',
      'Il Bene 😇',
      'Episodio 100',
      '0 Ricette completate',
      '1.500 ₭',
      '',
      'Armatura 🛡 - (vuoto)',
      'Amuleto 🩺 - (vuoto)',
      'Arma 🗡 - (vuoto)',
    ].join('\n');
    await run.group('LoreGameBot', PROFILE);
    const asked = await run.group('bob', '/negozio');
    const listing = await run.group('LoreGameBot', SHOP('bob', PIGNA, MESTOLO), {
      replyTo: asked,
    });
    const time = run.clock.now();
    run.clock.advance(MIN);
    await run.edit(
      listing,
      'bob, sei sicuro di voler comprare un mestolo [M4] [equipaggiabile 🗡] per 1.000 ₭?',
      { replyTo: asked, time }
    );
    run.clock.advance(MIN);
    await run.edit(listing, SHOP('bob', PIGNA, MESTOLO.replace('🛒', '✅')), {
      replyTo: asked,
      time,
    });
    expect(run.of('loregame.purchase')).toMatchObject([
      {
        player: { username: 'bob' },
        owner: false,
        item: 'un mestolo',
        rarity: 'M4',
        price: 1000,
        qty: 1,
        // Its listing, and when it was first sent: the event's time is the edit's.
        message: listing,
        sent: time,
      },
    ]);
    expect(run.of('loregame.shop').map((e) => [e['message'], e['sent']])).toEqual([
      [listing, undefined],
      [listing, time],
    ]);
    expect(run.read('inventory', { player: 'bob' })).toMatchObject({
      items: { 'un mestolo': { qty: 1, via: 'purchase', rarity: 'M4' } },
    });
    expect(run.read('stat', { player: 'bob', stat: 'coins' })).toMatchObject({
      value: 500,
      exact: true,
    });
    expect(shopNow(run, 'bob').items.map((i) => i.bought)).toEqual([false, true]);
    await run.core.stop();
  });

  it('reads a generator used, paired with its confirmation, and the moving box opened', async () => {
    const run = await bootState(path.join(dir, 'generators'), { group: true });
    const asked = await run.group('bob', '/generaoggetto');
    await run.group('LoreGameBot', "Stai per generare l'oggetto una pigna. Sei sicuro?", {
      replyTo: asked,
    });
    // Another player's confirmation between, and an outcome no one waits for: of no one.
    const other = await run.group('carol', '/generaguardiano');
    await run.group('LoreGameBot', 'Stai per generare il guardiano Gino. Sei sicuro?', {
      replyTo: other,
    });
    await run.group('LoreGameBot', 'La tua idea si materializza... hai generato un sasso [B1]!');
    run.clock.advance(MIN);
    await run.group(
      'LoreGameBot',
      'La tua idea si materializza... hai generato una pigna [B2]!\n\nHai ottenuto 100₭!'
    );
    expect(run.of('loregame.generated')).toMatchObject([
      { player: null, owner: false, kind: 'item', name: 'un sasso', confirmation: null },
      {
        player: { username: 'bob' },
        owner: false,
        kind: 'item',
        name: 'una pigna',
        code: 'B2',
        reward: 100,
      },
    ]);
    expect(run.read('catalogue')).toMatchObject({ 'una pigna': { via: 'generated' } });
    await run.group('LoreGameBot', 'bob, apri lo scatolone 📦 e trovi:\n> un mestolo [M4]');
    expect(run.of('loregame.used')).toMatchObject([
      {
        player: { username: 'bob' },
        item: 'uno scatolone da trasloco 📦',
        found: [{ item: 'un mestolo' }],
      },
    ]);
    expect(run.read('inventory', { player: 'bob' })).toMatchObject({
      items: { 'un mestolo': { qty: 1, via: 'used' } },
    });
    await run.core.stop();
  });

  it('keeps the shop from 0.38.0 on, nothing known of it before', async () => {
    const dir2 = path.join(dir, 'v18');
    const run = await bootState(dir2, { group: true });
    await run.group('LoreGameBot', SHOP('bob', PIGNA));
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.37.0 kept it: no shop.
    delete kept.state.shop;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 17 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('shopSeen')).toEqual({});
    await again.group('LoreGameBot', SHOP('bob', MESTOLO));
    expect(shopNow(again).items.map((i) => i.item)).toEqual(['un mestolo']);
    await again.core.stop();
  });
});

describe('the catalogue, every item seen in the game (§6)', () => {
  type Catalogue = Record<
    string,
    { rarity: string; tags: string[]; first: string; via: string; seen: string | null }
  >;

  it('keeps each item the first time it is seen anywhere, and announces it', async () => {
    const run = await bootState(path.join(dir, 'cat'), { group: true });
    const at = () => new Date(run.clock.now()).toISOString();
    const t0 = at();
    // bob's drop, in the group.
    const turn = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: turn });
    // carol's inventory, a minute later: the pigna again, and a mestolo.
    run.clock.advance(MIN);
    const asked = await run.group('carol', '/zaino');
    await run.group(
      'LoreGameBot',
      [
        'carol, hai:',
        '> una pigna [B1] x2',
        '> un mestolo (2 - 6) [M2] [equipaggiabile 🗡] x1',
      ].join('\n'),
      { replyTo: asked }
    );
    // The shop: the mestolo's tags told otherwise, and a sasso.
    run.clock.advance(MIN);
    await run.group(
      'LoreGameBot',
      ['dave, oggi nel negozio:', '- 🛒 un mestolo [M2] 400₭', '- 🛒 un sasso [B2] 50₭'].join('\n')
    );
    const catalogue = run.read('catalogue') as Catalogue;
    const t1 = new Date(Date.parse(t0) + MIN).toISOString();
    expect(catalogue).toEqual({
      'una pigna': { rarity: 'B1', tags: [], first: t0, via: 'drop', seen: t0 },
      'un mestolo': { rarity: 'M2', tags: [], first: t1, via: 'inventory', seen: t1 },
      'un sasso': { rarity: 'B2', tags: [], first: at(), via: 'shop', seen: at() },
    });
    expect(run.of('loregame-state.itemsCatalogued').map((e) => e['items'])).toEqual([
      [{ item: 'una pigna', rarity: 'B1', tags: [], via: 'drop', seen: t0 }],
      [
        {
          item: 'un mestolo',
          rarity: 'M2',
          tags: ['equipaggiabile 🗡'],
          via: 'inventory',
          seen: t1,
        },
      ],
      [{ item: 'un sasso', rarity: 'B2', tags: [], via: 'shop', seen: at() }],
    ]);
    await run.core.stop();
  });

  it('adds the items an ingredient picker names, page by page, discovered by their first owner', async () => {
    const d = path.join(dir, 'picker');
    const run = await bootState(d, { group: true });
    let n = 1;
    const text = (filter: string, ...selected: string[]) =>
      [
        'Seleziona ingredienti per la ricetta',
        `Filtro attivo: ${filter}`,
        `Selezionati: ${selected.length}/7 (minimo 3)`,
        ...(selected.length === 0 ? [] : ['', 'Ingredienti selezionati (per tier):', ...selected]),
        '',
        `Pagina ${n}/2`,
      ].join('\n');
    const CONTROLS = [['◀️', '▶️'], ['Filtra livello 🔍']];
    const said = run.clock.now();
    const t0 = new Date(said).toISOString();
    const first = [['▫️ una pigna 🌲'], ['▫️ una scala lun...'], ...CONTROLS];
    await run.owner('/generaricetta');
    await run.bot(text('Nessuno'), { id: '900', buttons: first });
    // The second page, then the first again: nothing new; then the filter's menu, no item's.
    run.clock.advance(MIN);
    const at = { chat: '@LoreGameBot', time: said };
    n = 2;
    await run.edit('900', text('Nessuno'), { ...at, buttons: [['▫️ un sasso'], ...CONTROLS] });
    n = 1;
    await run.edit('900', text('Nessuno'), { ...at, buttons: first });
    await run.edit('900', 'Il Male 👿\n\nScegli un filtro:', {
      ...at,
      buttons: [['▫️ Altrove [M1]']],
    });
    // The long one selected: its text names it whole.
    await run.edit('900', text('Nessuno', '▫️ una scala lunghissima [L1] [usabile]'), {
      ...at,
      buttons: [['▫️ una pigna 🌲'], ['✅ una scala lun...'], ...CONTROLS],
    });
    const t1 = new Date(run.clock.now()).toISOString();
    expect(run.of('loregame.ingredients')).toMatchObject([
      { t: said, message: '900', items: [{ item: 'una pigna 🌲', rarity: '', tags: null }] },
      { t: said + MIN, edited: true, items: [{ item: 'un sasso' }] },
      { edited: true, items: [{ item: 'una scala lunghissima', rarity: 'L1', tags: ['usabile'] }] },
    ]);
    expect(run.read('catalogue')).toEqual({
      'una pigna 🌲': { rarity: '', tags: [], first: t0, via: 'recipe', seen: t0 },
      'un sasso': { rarity: '', tags: [], first: t1, via: 'recipe', seen: t1 },
      'una scala lunghissima': {
        rarity: 'L1',
        tags: ['usabile'],
        first: t1,
        via: 'recipe',
        seen: t1,
      },
    });
    expect(run.of('loregame-state.itemsCatalogued')).toHaveLength(3);
    expect(run.read('discoveries')).toEqual([]);
    expect(run.read('creations')).toEqual([]);
    // Played back: catalogued, announced to no one.
    await run.bot(text('Nessuno'), { id: '901', buttons: [['▫️ un vaso']], playback: true });
    expect(run.read('catalogue')).toMatchObject({ 'un vaso': { via: 'recipe' } });
    expect(run.of('loregame-state.itemsCatalogued')).toHaveLength(3);
    // Its first owner discovers it then, and its rarity is known.
    const turn = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna 🌲 [B1]'), { replyTo: turn });
    expect(run.of('loregame-state.discovery')).toMatchObject([
      { kind: 'item', name: 'una pigna 🌲', via: 'drop' },
    ]);
    expect(run.read('catalogue')).toMatchObject({
      'una pigna 🌲': { rarity: 'B1', first: t0, via: 'recipe' },
    });
    await run.core.stop();
  });

  it('adds the item a forwarded creation names, a fact of its log, and no discovery', async () => {
    const d = path.join(dir, 'forwarded');
    const run = await bootState(d, { group: true });
    const made = '2026-11-01T09:30:00.000Z';
    const lantern = { item: 'la lanterna di vetro', rarity: 'X', at: made };
    // bob's drop: an item the catalogue lists already.
    const turn = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: turn });
    const pigna = (run.read('catalogue') as Catalogue)['una pigna'];

    expect(run.act('catalogueForwarded', lantern)).toEqual({ ok: true, added: true });
    expect(run.act('catalogueForwarded', { ...lantern, item: 'una pigna' })).toEqual({
      ok: true,
      added: false,
    });
    await run.settle();
    // Forwarded again: nothing logged.
    for (const again of [lantern, { ...lantern, item: 'una pigna' }])
      expect(run.act('catalogueForwarded', again)).toEqual({ ok: true, added: false });
    // Refused, nothing written: no name, no rarity, no time.
    expect(run.act('catalogueForwarded', { ...lantern, item: '' })).toMatchObject({ ok: false });
    expect(run.act('catalogueForwarded', { item: 'un vaso', at: made })).toMatchObject({
      ok: false,
    });
    expect(run.act('catalogueForwarded', { item: 'un vaso', rarity: 'X', at: 'ieri' })).toEqual({
      ok: false,
      error: 'not a time',
    });
    await run.settle();
    const catalogue = run.read('catalogue') as Catalogue;
    expect(catalogue['la lanterna di vetro']).toEqual({
      rarity: 'X',
      tags: [],
      first: made,
      via: 'forwarded',
      seen: null,
    });
    expect(catalogue['una pigna']).toEqual(pigna);
    expect(catalogue['un vaso']).toBeUndefined();
    // Of the pigna, listed already, when it was made alone (§6.10).
    expect(run.of('loregame-state.forwarded')).toEqual([
      expect.objectContaining({ ...lantern, t: run.clock.now() }),
      expect.objectContaining({ ...lantern, item: 'una pigna', t: run.clock.now() }),
    ]);
    expect(run.read('get', { path: 'names' })).toEqual({
      pairs: [],
      made: { 'una pigna': [made] },
    });
    expect(run.of('loregame-state.itemsCatalogued').map((e) => e['items'])).toEqual([
      [expect.objectContaining({ item: 'una pigna', via: 'drop' })],
      [{ item: 'la lanterna di vetro', rarity: 'X', tags: [], via: 'forwarded', seen: null }],
    ]);
    // No discovery: it owns the item for no one.
    expect(run.read('discovery', { kind: 'item', name: 'la lanterna di vetro' })).toBeNull();
    expect(run.of('loregame-state.discovery').map((e) => e['name'])).toEqual(['una pigna']);

    // carol drops it: discovered by her, seen by the game then; its rarity as told now, its first
    // and via kept. dave drops one later: seen stays.
    run.clock.advance(MIN);
    const dropped = new Date(run.clock.now()).toISOString();
    const hers = await run.group('carol', '/lore');
    await run.group('LoreGameBot', gain('la lanterna di vetro [R+]'), { replyTo: hers });
    run.clock.advance(MIN);
    const his = await run.group('dave', '/lore');
    await run.group('LoreGameBot', gain('la lanterna di vetro [R+]'), { replyTo: his });
    expect(run.read('discovery', { kind: 'item', name: 'la lanterna di vetro' })).toMatchObject({
      via: 'drop',
      by: { username: 'carol' },
    });
    expect((run.read('catalogue') as Catalogue)['la lanterna di vetro']).toEqual({
      rarity: 'R+',
      tags: [],
      first: made,
      via: 'forwarded',
      seen: dropped,
    });
    await run.core.stop();

    // Rebuilt from the log (a history of no event): the fact read back, at its place in the log.
    startAt(d, '2026-10-01T00:00:00.000Z');
    const again = await bootState(d, { group: true });
    await again.settle();
    expect((again.read('catalogue') as Catalogue)['la lanterna di vetro']).toEqual({
      rarity: 'R+',
      tags: [],
      first: made,
      via: 'forwarded',
      seen: dropped,
    });
    expect(again.read('discovery', { kind: 'item', name: 'la lanterna di vetro' })).toMatchObject({
      by: { username: 'carol' },
    });
    // Nothing announced of a rebuild.
    expect(again.of('loregame-state.itemsCatalogued')).toEqual([]);
    await again.core.stop();
  });

  it('keeps a forwarded item never seen otherwise across a rebuild, and refuses it stopped', async () => {
    const d = path.join(dir, 'forwarded-alone');
    const run = await bootState(d, { group: true });
    const lamp = { item: 'una lampada spenta', rarity: 'B3', at: '2026-11-05T08:00:00.000Z' };
    expect(run.act('catalogueForwarded', lamp)).toEqual({ ok: true, added: true });
    await run.settle();
    await run.core.stop();
    expect(run.act('catalogueForwarded', { ...lamp, item: 'un altro' })).toEqual({
      ok: false,
      error: 'not running',
    });
    startAt(d, '2026-10-01T00:00:00.000Z');
    const again = await bootState(d, { group: true });
    await again.settle();
    expect(again.read('catalogue')).toEqual({
      'una lampada spenta': {
        rarity: 'B3',
        tags: [],
        first: lamp.at,
        via: 'forwarded',
        seen: null,
      },
    });
    // Listed already: nothing written again.
    expect(again.act('catalogueForwarded', lamp)).toEqual({ ok: true, added: false });
    expect(again.of('loregame-state.forwarded')).toEqual([]);
    await again.core.stop();
  });

  it('gives each entry kept before 0.75.0 when the game saw it, from what the state holds', async () => {
    const d = path.join(dir, 'seen-migration');
    const run = await bootState(d, { group: true });
    const t0 = new Date(run.clock.now()).toISOString();
    const turn = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: turn });
    const made = '2026-11-01T09:30:00.000Z';
    for (const item of ['la lanterna di vetro', 'un vaso blu'])
      expect(run.act('catalogueForwarded', { item, rarity: 'X', at: made })).toMatchObject({
        added: true,
      });
    // carol drops the vaso: discovered by her, held by her.
    run.clock.advance(MIN);
    const dropped = new Date(run.clock.now()).toISOString();
    const hers = await run.group('carol', '/lore');
    await run.group('LoreGameBot', gain('un vaso blu [X]'), { replyTo: hers });
    await run.settle();
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.74.0 kept it: no entry with `seen`.
    const unseen = (catalogue: Record<string, Record<string, unknown>>) =>
      Object.fromEntries(
        Object.entries(catalogue).map(([item, c]) => {
          const { seen: _, ...rest } = c;
          return [item, rest];
        })
      );
    kept.state.catalogue = unseen(kept.state.catalogue);
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, 'state-before-history.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 8 }));
    const again = await bootState(d, { group: true });
    const catalogue = again.read('catalogue') as Catalogue;
    expect(catalogue['una pigna']).toMatchObject({ via: 'drop', seen: t0 });
    expect(catalogue['un vaso blu']).toMatchObject({
      via: 'forwarded',
      first: made,
      seen: dropped,
    });
    expect(catalogue['la lanterna di vetro']).toMatchObject({ via: 'forwarded', seen: null });
    // The state kept before a rebuild, given it as the state is; nothing announced.
    const before = JSON.parse(
      fs.readFileSync(path.join(docs, 'state-before-history.json'), 'utf8')
    );
    expect(before.state.catalogue).toEqual(catalogue);
    expect(again.of('loregame-state.itemsCatalogued')).toEqual([]);
    await again.core.stop();
  });

  it('is seeded from the items the state held, by the migration to 0.39.0', async () => {
    const dir2 = path.join(dir, 'v19');
    const run = await bootState(dir2, { group: true });
    await run.turn(gain('un sasso [B1]'));
    await run.group('LoreGameBot', 'bob, oggi nel negozio:\n- 🛒 una pigna [B1] 200₭');
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.38.0 kept it: no catalogue; a place's items besides.
    delete kept.state.catalogue;
    kept.state.places = {
      B2: {
        name: 'Il Bosco',
        level: 3,
        items: [{ item: 'un ramo', rarity: 'B1', tags: ['usabile'], level: null }],
        guardians: [],
        exits: [],
        as_of: '2026-11-01T00:00:00.000Z',
      },
    };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 18 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('catalogue')).toEqual({
      'un ramo': {
        rarity: 'B1',
        tags: ['usabile'],
        first: '2026-11-01T00:00:00.000Z',
        via: 'place',
        seen: '2026-11-01T00:00:00.000Z',
      },
      'una pigna': {
        rarity: 'B1',
        tags: [],
        first: '2026-11-06T00:00:00.000Z',
        via: 'shop',
        seen: '2026-11-06T00:00:00.000Z',
      },
      'un sasso': {
        rarity: 'B1',
        tags: [],
        first: new Date(T0).toISOString(),
        via: 'drop',
        seen: new Date(T0).toISOString(),
      },
    });
    await again.core.stop();
  });

  it('keeps, by the migration to 0.84.0, each recipe’s ingredients without a count', async () => {
    const d = path.join(dir, 'recipe-migration');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    const as_of = new Date(run.clock.now()).toISOString();
    const zuppa = { level: 1, made: { item: 'il brodo', rarity: 'L1', tags: [] }, as_of };
    const rapa = { item: 'una rapa', rarity: 'B1', tags: [] };
    const pentola = { item: 'una pentola', rarity: 'B2', tags: ['usabile'] };
    const torta = { level: 2, ingredients: [], made: null, as_of };
    // As 0.83.0 kept them: a count with each ingredient, none where not known.
    kept.state.recipes = {
      'La zuppa': {
        ...zuppa,
        ingredients: [
          { ...rapa, qty: 1 },
          { ...pentola, qty: null },
        ],
      },
      'La torta': torta,
    };
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, 'state-before-history.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 5 }));
    const migrated = await bootState(d);
    const recipes = {
      'La zuppa': { ...zuppa, ingredients: [rapa, pentola] },
      'La torta': torta,
    };
    expect(migrated.read('get', { path: 'recipes' })).toEqual(recipes);
    // The rest of the state as it was: migrated, not rebuilt.
    expect(migrated.read('held')).toEqual({ 'un sasso': 1 });
    const before = JSON.parse(
      fs.readFileSync(path.join(docs, 'state-before-history.json'), 'utf8')
    );
    expect(before.state).toEqual({ ...kept.state, recipes });
    await migrated.core.stop();
  });

  it('reads the recipes: a list, an answer, one made', async () => {
    const run = await bootState(path.join(dir, 'recipes'), { group: true });
    await run.group('bob', '/ricetta');
    await run.group(
      'LoreGameBot',
      '@bob, ecco le ricette a tua disposizione:\n- La zuppa [L1] [manca 1]\n\nScrivi /ricetta <nome ricetta> per vedere quali oggetti ti mancano per una certa ricetta!'
    );
    await run.group('bob', '/ricetta zuppa');
    await run.group(
      'LoreGameBot',
      '@bob, per fare la ricetta La zuppa ti mancano:\n- una rapa [B1] x1\n\nMentre hai già:\n- una pentola [B2] x2'
    );
    run.clock.advance(MIN);
    await run.group('bob', '/ricetta zuppa');
    await run.group(
      'LoreGameBot',
      '@bob, prendi in mano:\n- una pentola [B2] x1\n- una rapa [B1] x1\n\ne mescoli.\n\nOttieni: il brodo [L1]!'
    );
    expect(run.of('loregame.recipes')).toMatchObject([
      { player: { username: 'bob' }, owner: false },
    ]);
    expect(run.of('loregame.recipe')).toMatchObject([
      { player: { username: 'bob' }, name: 'La zuppa' },
    ]);
    expect(run.of('loregame.recipeMade')).toMatchObject([
      { made: { item: 'il brodo' }, story: 'e mescoli.', answer: expect.any(String) },
    ]);
    // Its first craft: the recipe's discovery (#22), and the item's it gave, each announced live.
    expect(run.read('discovery', { kind: 'recipe', name: 'La zuppa' })).toMatchObject({
      kind: 'recipe',
      recipe: 'La zuppa',
      item: 'il brodo',
      story: 'e mescoli.',
      by: { username: 'bob' },
      chat: GROUP,
    });
    expect(run.read('discoveries', { kind: 'item', player: 'bob' })).toMatchObject([
      { name: 'il brodo', via: 'craft' },
    ]);
    expect(run.of('loregame-state.discovery')).toMatchObject([
      { kind: 'item', name: 'il brodo' },
      { kind: 'recipe', name: 'La zuppa' },
    ]);
    expect(run.read('recipe', { name: 'zuppa', player: 'bob' })).toMatchObject({
      name: 'La zuppa',
      level: 1,
      made: { item: 'il brodo' },
      // Made: marked as their list will mark it.
      player: { lacking: null, starred: true },
    });
    expect(run.read('inventory', { player: 'bob' })).toMatchObject({
      items: { 'una pentola': { qty: 1, exact: true }, 'il brodo': { qty: 1, via: 'recipe' } },
    });
    expect(Object.keys(run.read('recipes') as object)).toEqual(['La zuppa']);
    // Its description, one field: the craft's story, the one copy recorded.
    expect(run.read('recipes')).toMatchObject({
      'La zuppa': { description: 'e mescoli.', described: 'discovery' },
    });
    expect(run.read('recipe', { name: 'zuppa' })).toMatchObject({
      description: 'e mescoli.',
      described: 'discovery',
    });
    // Another player's make, with no list of theirs: made all the same.
    await run.group(
      'LoreGameBot',
      '@carol, prendi in mano:\n- una pentola [B2] x1\n- una rapa [B1] x1\n\ne mescoli.\n\nOttieni: il brodo [L1]!'
    );
    expect(run.read('recipe', { name: 'zuppa', player: 'carol' })).toMatchObject({
      player: { level: 1, lacking: null, items: null, starred: true },
    });
    // A list is the authority: one without the mark says it is not.
    await run.group(
      'LoreGameBot',
      '@bob, ecco le ricette a tua disposizione:\n- La zuppa [L1] [manca 2]'
    );
    expect(run.read('recipe', { name: 'zuppa', player: 'bob' })).toMatchObject({
      player: { lacking: 2, starred: false },
    });
    await run.core.stop();
  });

  it('keeps the recipes from 0.44.0 on, none known before', async () => {
    const dir2 = path.join(dir, 'v19');
    const run = await bootState(dir2, { group: true });
    await run.group(
      'LoreGameBot',
      '@bob, ecco le ricette a tua disposizione:\n- La zuppa [L1] [*]'
    );
    await run.core.stop();
    const docs = path.join(dir2, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    // As 0.43.0 kept it: no recipes, a player's neither.
    delete kept.state.recipes;
    delete kept.state.players.bob.recipes;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 19 }));
    const again = await bootState(dir2, { group: true });
    expect(again.read('recipes')).toEqual({});
    expect(again.read('player', { name: 'bob' })).toMatchObject({ recipes: {} });
    await again.core.stop();
  });
});

// A picture: a JPEG's first bytes, 32 by 16, as invented as the places.
const jpeg = (n: number): Uint8Array =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, n]);
const ARRIVED = (place: string) => `WOOSH! Sei arrivato alla Stagione ${place}!`;
const HERE = (place: string) =>
  `Ti trovi nella stagione ${place}\n\nRequisiti d'accesso (oggetti consumati all'arrivo)\n> Livello 1\n\nPuoi andare in:\n> Il Bosco Inventato ⛅️ [B1]`;
type Media = { id: string | null; kind: string; source: { via: string; message: string } }[];
const mediaOf = (
  run: { read: (n: string, i?: Record<string, unknown>) => unknown },
  code: string
): Media => (run.read('get', { path: `places.${code}.media` }) ?? []) as Media;
const filesOf = (d: string): string[] => {
  const files = path.join(d, 'data', 'instances', 'loregame-state', 'files');
  return fs.existsSync(files) ? fs.readdirSync(files).filter((f) => !f.startsWith('.')) : [];
};

describe('the pictures of the places', () => {
  it('fetches a place’s picture once, at its first sight, and answers its bytes', async () => {
    const d = path.join(dir, 'pictures');
    const run = await bootState(d, { photos: true });
    const asked = await run.group('bob', '/vai bosco');
    const answer = await run.group('LoreGameBot', ARRIVED('Il Bosco Inventato ⛅️ [B1]'), {
      replyTo: asked,
      photo: { data: jpeg(1), mime: 'image/jpeg' },
    });
    await run.fetched();
    const id = mediaIdOf(jpeg(1));
    expect(mediaOf(run, 'B1')).toEqual([
      {
        id,
        kind: 'image',
        mime: 'image/jpeg',
        width: 32,
        height: 16,
        source: { chat: GROUP, message: answer, via: 'arrival', at: new Date(T0).toISOString() },
      },
    ]);
    expect(filesOf(d)).toEqual([`sha256-${id.slice(7)}`]);
    expect(run.read('media', { id })).toEqual({
      ok: true,
      media: { data: jpeg(1), mime: 'image/jpeg', width: 32, height: 16 },
    });
    expect(run.read('places')).toMatchObject({ B1: { media: [{ id }] } });
    // Seen again, another picture: not fetched again.
    const v = await run.group('bob', '/v');
    await run.group('LoreGameBot', HERE('Il Bosco Inventato ⛅️ [B1]'), {
      replyTo: v,
      photo: { data: jpeg(2), mime: 'image/jpeg' },
    });
    await run.fetched();
    expect(mediaOf(run, 'B1')).toHaveLength(1);
    // A message the account finds no photo in: another kind of media, kept with its source.
    const go = await run.group('bob', '/vai prato');
    const plain = await run.group('LoreGameBot', ARRIVED('Il Prato Finto 🌾 [B2]'), {
      replyTo: go,
    });
    await run.fetched();
    expect(mediaOf(run, 'B2')).toEqual([
      expect.objectContaining({
        id: null,
        kind: 'other',
        source: expect.objectContaining({ message: plain, via: 'arrival' }),
      }),
    ]);
    // Refused: not fetched, tried again at its next sight.
    const up = await run.group('bob', '/vai colle');
    await run.group('LoreGameBot', ARRIVED('Il Colle Finto ⛰ [B3]'), {
      replyTo: up,
      photo: 'MESSAGE_ID_INVALID',
    });
    await run.fetched();
    expect(mediaOf(run, 'B3')).toMatchObject([{ id: null, kind: 'unknown' }]);
    const again = await run.group('bob', '/v');
    await run.group('LoreGameBot', HERE('Il Colle Finto ⛰ [B3]'), {
      replyTo: again,
      photo: { data: jpeg(1), mime: 'image/jpeg' },
    });
    await run.fetched();
    expect(mediaOf(run, 'B3')).toMatchObject([
      { kind: 'unknown' },
      { id, kind: 'image', source: { via: 'v' } },
    ]);
    // The same picture twice is one file.
    expect(filesOf(d)).toHaveLength(1);
    // A refusal to enter shows no place's picture.
    const no = await run.group('bob', '/vai cima');
    await run.group(
      'LoreGameBot',
      "Non hai accesso a La Cima Finta 🗻 [B4]!\n\nRequisiti d'accesso per La Cima Finta 🗻 [B4] (oggetti consumati all'arrivo)\n> Livello 6",
      { replyTo: no, photo: { data: jpeg(3), mime: 'image/jpeg' } }
    );
    await run.fetched();
    expect(mediaOf(run, 'B4')).toEqual([]);
    expect(run.read('media', { id: 'B1' })).toEqual({ ok: false, error: "not a picture's id: B1" });
    expect(run.read('media', { id: mediaIdOf(jpeg(9)) })).toEqual({ ok: true, media: null });
    await run.core.stop();
    // Kept across a restart.
    const back = await bootState(d, { photos: true });
    expect(mediaOf(back, 'B1')).toMatchObject([{ id }]);
    expect(back.read('media', { id })).toMatchObject({ ok: true, media: { data: jpeg(1) } });
    await back.core.stop();
  });

  it('takes a season’s picture from its creation card, the earliest sight', async () => {
    const run = await bootState(path.join(dir, 'creation'), { photos: true });
    const asked = await run.group('bob', '/generastagione');
    await run.group('LoreGameBot', 'Stai per generare la stagione La Cima Finta 🗻. Sei sicuro?', {
      replyTo: asked,
    });
    const card = await run.group(
      'LoreGameBot',
      'La tua idea si materializza... hai generato la stagione La Cima Finta 🗻 [B9]!',
      { photo: { data: jpeg(4), mime: 'image/jpeg' } }
    );
    await run.fetched();
    expect(run.of('loregame.generated')).toMatchObject([{ kind: 'season', answer: card }]);
    expect(run.read('places')).toMatchObject({
      B9: {
        name: 'La Cima Finta 🗻',
        level: null,
        media: [{ id: mediaIdOf(jpeg(4)), source: { via: 'creation', message: card } }],
      },
    });
    await run.core.stop();
  });

  it('keeps where a place was first seen, without its bytes, with no photo edge', async () => {
    const run = await bootState(path.join(dir, 'unwired'), { group: true });
    for (const place of ['Il Bosco Inventato ⛅️ [B1]', 'Il Bosco Inventato ⛅️ [B1]']) {
      const asked = await run.group('bob', '/vai bosco');
      await run.group('LoreGameBot', ARRIVED(place), { replyTo: asked });
    }
    await run.fetched();
    expect(mediaOf(run, 'B1')).toMatchObject([
      { id: null, kind: 'unknown', source: { via: 'arrival' } },
    ]);
    await run.core.stop();
  });

  it("takes a seed of the players' sightings, and leaves the pictures and files as they are (#19)", async () => {
    const d = path.join(dir, 'sightings');
    const run = await bootState(d, { photos: true, ids: true });
    const asked = await run.group('bob', '/vai bosco', { senderId: '2000' });
    await run.group('LoreGameBot', ARRIVED('Il Bosco Inventato ⛅️ [B1]'), {
      replyTo: asked,
      photo: { data: jpeg(1), mime: 'image/jpeg' },
    });
    await run.fetched();
    const pictures = mediaOf(run, 'B1');
    expect(pictures).toHaveLength(1);
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const files = filesOf(d);
    const bytes = files.map((f) =>
      fs.readFileSync(path.join(d, 'data', 'instances', 'loregame-state', 'files', f))
    );
    // A media seed it cannot read stays where it is, untouched by the sightings' seed.
    fs.writeFileSync(path.join(docs, 'media-seed.json'), JSON.stringify({ places: [] }));
    const seed = {
      owner: OWNER_ID,
      players: {
        '2000': {
          name: 'Bob Rossi',
          steps: { B3: { first: '2026-09-01T10:00:00.000Z', last: '2026-09-02T10:00:00.000Z' } },
        },
        '3000': {
          name: 'Carla',
          steps: { M2: { first: '2026-09-05T10:00:00.000Z', last: '2026-09-05T10:00:00.000Z' } },
        },
      },
    };
    fs.writeFileSync(path.join(docs, 'sightings-seed.json'), JSON.stringify(seed));
    // Without its photo edge: no picture is fetched, none dropped.
    const again = await bootState(d, { group: true, ids: true });
    await again.settle();
    expect(fs.existsSync(path.join(docs, 'sightings-seed.json'))).toBe(false);
    expect(fs.readFileSync(path.join(docs, 'media-seed.json'), 'utf8')).toBe('{"places":[]}');
    expect(mediaOf(again, 'B1')).toEqual(pictures);
    expect(filesOf(d)).toEqual(files);
    expect(files.map((f) => fs.readFileSync(path.join(docs, 'files', f)))).toEqual(bytes);
    // Bob's mark through time: the seed's B3 from 1 September, by id, or by username once the
    // account's people directory knows it (it resolves the username at query time).
    expect(again.read('mark', { name: 'bob', at: '2026-09-01T12:00:00.000Z' })).toBeNull();
    await again.group('bob', 'ciao a tutti', { senderId: '2000' });
    expect(again.read('mark', { name: 'bob', at: '2026-09-01T12:00:00.000Z' })).toEqual({
      step: 3,
      code: 'B3',
      since: '2026-09-01T10:00:00.000Z',
    });
    expect(again.read('mark', { name: '2000', at: '2026-08-31T00:00:00.000Z' })).toBeNull();
    expect(again.read('mark', { name: '3000' })).toMatchObject({ code: 'M2' });
    expect(again.read('mark', { name: 'nobody' })).toBeNull();
    expect(again.read('get', { path: 'owner.player' })).toEqual({ id: OWNER_ID });
    await again.core.stop();
  });

  it('takes a seed of the exports’ pictures at its next start, once', async () => {
    const d = path.join(dir, 'seeded');
    const run = await bootState(d, { photos: true });
    const asked = await run.group('bob', '/vai bosco');
    await run.group('LoreGameBot', ARRIVED('Il Bosco Inventato ⛅️ [B1]'), {
      replyTo: asked,
      photo: { data: jpeg(1), mime: 'image/jpeg' },
    });
    await run.fetched();
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const source = (message: string, at: string) => ({
      chat: 'Il Gruppo',
      message,
      via: 'export',
      at,
    });
    const image = (n: number, message: string, at: string) => ({
      id: mediaIdOf(jpeg(n)),
      kind: 'image',
      mime: 'image/jpeg',
      source: source(message, at),
    });
    const b64 = (n: number) => Buffer.from(jpeg(n)).toString('base64');
    fs.writeFileSync(
      path.join(docs, 'media-seed.json'),
      JSON.stringify({
        places: {
          // Older than the live one, another picture; then the same picture as live.
          B1: {
            name: 'Il Bosco Inventato ⛅️',
            media: [
              image(5, '7', '2026-10-01T00:00:00.000Z'),
              image(1, '8', '2026-10-02T00:00:00.000Z'),
            ],
          },
          M7: { name: 'Il Fondo Finto 🌋', media: [image(6, '9', '2026-10-03T00:00:00.000Z')] },
          // A picture whose bytes it was not given.
          M8: { name: 'Il Pozzo Finto', media: [image(7, '10', '2026-10-03T00:00:00.000Z')] },
        },
        files: {
          [mediaIdOf(jpeg(5))]: b64(5),
          [mediaIdOf(jpeg(6))]: b64(6),
          [mediaIdOf(jpeg(8))]: b64(9),
        },
      })
    );
    const again = await bootState(d, { photos: true });
    await again.settle();
    expect(mediaOf(again, 'B1').map((m) => [m.id, m.source.via])).toEqual([
      [mediaIdOf(jpeg(5)), 'export'],
      [mediaIdOf(jpeg(1)), 'arrival'],
    ]);
    expect(again.read('places')).toMatchObject({
      M7: { name: 'Il Fondo Finto 🌋', media: [{ id: mediaIdOf(jpeg(6)) }] },
    });
    expect(mediaOf(again, 'M8')).toEqual([]);
    expect(filesOf(d)).toHaveLength(3);
    expect(again.read('media', { id: mediaIdOf(jpeg(6)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(6), mime: 'image/jpeg', width: 32, height: 16 },
    });
    expect(fs.existsSync(path.join(docs, 'media-seed.json'))).toBe(false);
    await again.core.stop();
    // A seed it cannot read is left where it is.
    fs.writeFileSync(path.join(docs, 'media-seed.json'), JSON.stringify({ places: [] }));
    const third = await bootState(d, { photos: true });
    expect(fs.existsSync(path.join(docs, 'media-seed.json'))).toBe(true);
    await third.core.stop();
  });

  it('takes a seed’s requirements of places, older than none it holds', async () => {
    const d = path.join(dir, 'seeded-requirements');
    const run = await bootState(d, { group: true });
    const play = async (player: string, command: string, answer: string) => {
      const id = await run.group(player, command);
      await run.group('LoreGameBot', answer, { replyTo: id });
    };
    // B2 told live; M4 seen by /v alone, what it takes not told.
    await play(
      'bob',
      '/vai prato',
      "Non hai accesso a Il Prato Finto 🌾 [B2]!\n\nRequisiti d'accesso per Il Prato Finto 🌾 [B2] (oggetti consumati all'arrivo)\n> Livello 2\nTi serve:\n> un sasso [B2]"
    );
    await play(
      'bob',
      '/v',
      'Ti trovi nella stagione Il Lago Finto 🌊 [M4]\nPuoi andare in:\n> Il Fosso Finto [M3]'
    );
    const live = new Date(run.clock.now()).toISOString();
    expect(run.read('places')).toMatchObject({
      B2: { requirements_as_of: live },
      M4: { requirements_as_of: null, exits: [{ code: 'M3' }] },
    });
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const day = (n: number) => new Date(T0 + n * 24 * 60 * MIN).toISOString();
    const item = (name: string, rarity: string) => ({ item: name, rarity, tags: [], level: null });
    fs.writeFileSync(
      path.join(docs, 'media-seed.json'),
      JSON.stringify({
        places: {},
        files: {},
        requirements: {
          // Older than the live one: kept as told live.
          B2: {
            name: 'Il Prato Finto 🌾',
            level: 2,
            items: [item('una pigna', 'B2')],
            guardians: [],
            as_of: day(-1),
          },
          M4: {
            name: 'Il Lago Finto 🌊',
            level: 4,
            items: [item('una conchiglia 🐚', 'M4')],
            guardians: ['M3'],
            as_of: day(-2),
          },
          N3: { name: 'Il Limbo Finto 🕚', level: 3, items: [], guardians: [], as_of: day(-3) },
        },
      })
    );
    const again = await bootState(d, { group: true, at: T0 + 60 * MIN });
    await again.settle();
    expect(again.read('places')).toMatchObject({
      B2: { level: 2, items: [{ item: 'un sasso' }], requirements_as_of: live },
      M4: {
        name: 'Il Lago Finto 🌊',
        level: 4,
        items: [{ item: 'una conchiglia 🐚' }],
        guardians: ['M3'],
        exits: [{ code: 'M3' }],
        as_of: live,
        requirements_as_of: day(-2),
      },
      N3: { level: 3, items: [], exits: [], as_of: day(-3), requirements_as_of: day(-3) },
    });
    expect(fs.existsSync(path.join(docs, 'media-seed.json'))).toBe(false);
    // Told anew: the newer statement replaces the seed's.
    const id = await again.group('carol', '/req lago');
    await again.group(
      'LoreGameBot',
      "Requisiti d'accesso per Il Lago Finto 🌊 [M4] (oggetti consumati all'arrivo)\n> Livello 4\nTi serve:\n> un remo [M4]\nHai già:\n> Almeno un guardiano generato da [M3]",
      { replyTo: id }
    );
    expect(again.read('places')).toMatchObject({
      M4: {
        items: [{ item: 'un remo' }],
        requirements_as_of: new Date(T0 + 60 * MIN).toISOString(),
      },
    });
    expect(again.read('guardians')).toEqual({ M3: true });
    await again.core.stop();
  });

  it('dates the requirements the places kept before 0.46.0 told, none if never', async () => {
    const d = path.join(dir, 'v21');
    const run = await bootState(d, { group: true });
    const asked = await run.group('bob', '/vai bosco');
    await run.group('LoreGameBot', ARRIVED('Il Bosco Inventato ⛅️ [B1]'), { replyTo: asked });
    const v = await run.group('bob', '/v');
    await run.group(
      'LoreGameBot',
      'Ti trovi nella stagione Il Bosco Inventato ⛅️ [B1]\nPuoi andare in:\n> Il Prato Finto 🌾 [B2]',
      { replyTo: v }
    );
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    for (const p of Object.values(kept.state.places) as Record<string, unknown>[])
      delete p['requirements_as_of'];
    kept.state.places.B2 = { ...kept.state.places.B1, name: 'Il Prato Finto 🌾', level: 2 };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 21 }));
    const again = await bootState(d, { group: true });
    const at = new Date(T0).toISOString();
    expect(again.read('places')).toMatchObject({
      B1: { requirements_as_of: null },
      B2: { level: 2, requirements_as_of: at },
    });
    await again.core.stop();
  });

  it('adds the empty lists to the places kept before 0.45.0', async () => {
    const d = path.join(dir, 'v20');
    const run = await bootState(d, { group: true });
    const asked = await run.group('bob', '/vai bosco');
    await run.group('LoreGameBot', ARRIVED('Il Bosco Inventato ⛅️ [B1]'), { replyTo: asked });
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.places.B1.media;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: 20 }));
    const again = await bootState(d, { group: true });
    expect(again.read('places')).toMatchObject({
      B1: { name: 'Il Bosco Inventato ⛅️', media: [] },
    });
    await again.core.stop();
  });
});

/** A player's profile, as the bot answers `/info` (§5.5): the caption of their picture. */
const PROFILE_OF = (player: string) =>
  [
    `👤 ${player}`,
    '',
    '👥 Nessuna azienda',
    '',
    'Livello 3 (233 ⚔️)',
    '',
    'Il Bene 😇',
    'Episodio 10',
    '50 ₭',
  ].join('\n');

describe('the guardians and their pictures (#31)', () => {
  const GINO = 'Gino il Rospo 🐸';
  const RINO = 'Rino 🦏';
  /** A turn's answer that fought `enemy`, lost. */
  const fight = (enemy: string, level: number) =>
    `${HEADER}\nDurante il tuo cammino compare ${enemy} [L${level}]!\nIl combattimento inizia...\n${enemy} [L${level}] sconfigge Carol [L2]!\n\nTorni a casa dolorante e a mani vuote...`;
  type Run = Awaited<ReturnType<typeof bootState>>;
  /** Bob makes Gino in the group: the confirmation's message id, and the outcome's. */
  const makeGino = async (run: Run, photo?: Uint8Array): Promise<[string, string]> => {
    const asked = await run.group('bob', '/generaguardiano');
    const confirmation = await run.group(
      'LoreGameBot',
      `Stai per generare il guardiano ${GINO}. Sei sicuro?`,
      {
        replyTo: asked,
        ...(photo === undefined ? {} : { photo: { data: photo, mime: 'image/jpeg' } }),
      }
    );
    const outcome = await run.group(
      'LoreGameBot',
      `La tua idea si materializza... hai generato il guardiano ${GINO} [L3]!\n\nHai ottenuto 50₭!`
    );
    run.clock.advance(MIN);
    return [confirmation, outcome];
  };
  /** Carol's turn in the group that fought `enemy`: the answer's message id. */
  const fought = async (run: Run, enemy: string, level: number, photo?: Uint8Array) => {
    const turn = await run.group('carol', '/lore');
    const answer = await run.group('LoreGameBot', fight(enemy, level), {
      replyTo: turn,
      ...(photo === undefined ? {} : { photo: { data: photo, mime: 'image/jpeg' } }),
    });
    run.clock.advance(31 * MIN);
    return answer;
  };
  const guardianMedia = (run: Run, name: string): Media =>
    (run.read('get', { path: 'bestiary' }) as Record<string, { media: Media }>)[name]?.media ?? [];

  it('fetches a guardian’s picture from its confirmation, or a turn that fought it, once', async () => {
    const d = path.join(dir, 'guardians');
    const run = await bootState(d, { photos: true });
    const [confirmation] = await makeGino(run, jpeg(7));
    await run.fetched();
    expect(run.of('loregame.generated')).toMatchObject([{ kind: 'guardian', confirmation }]);
    expect(guardianMedia(run, GINO)).toEqual([
      {
        id: mediaIdOf(jpeg(7)),
        kind: 'image',
        mime: 'image/jpeg',
        width: 32,
        height: 16,
        source: {
          chat: GROUP,
          message: confirmation,
          via: 'confirmation',
          at: new Date(T0).toISOString(),
        },
      },
    ]);
    // Fought: not fetched again, its picture kept; another, fetched from the turn's answer.
    await fought(run, GINO, 4, jpeg(8));
    const answer = await fought(run, RINO, 6, jpeg(9));
    await run.fetched();
    expect(guardianMedia(run, GINO)).toHaveLength(1);
    expect(guardianMedia(run, RINO)).toMatchObject([
      { id: mediaIdOf(jpeg(9)), source: { message: answer, via: 'turn' } },
    ]);
    expect(run.read('media', { id: mediaIdOf(jpeg(9)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(9), mime: 'image/jpeg' },
    });
    // The read: each by name or author, its author its creation's, its picture the latest kept.
    expect(run.read('bestiary')).toMatchObject([
      { name: GINO, level: 4, author: { username: 'bob' }, picture: { id: mediaIdOf(jpeg(7)) } },
      { name: RINO, level: 6, author: null, picture: { id: mediaIdOf(jpeg(9)) } },
    ]);
    expect(run.read('bestiary', { author: 'BOB' })).toMatchObject([{ name: GINO }]);
    expect(run.read('bestiary', { name: RINO })).toMatchObject([{ name: RINO }]);
    await run.core.stop();
  });

  it('is filled at the start after its migration from the log, the pictures fetched', async () => {
    const d = path.join(dir, 'guardians-backfill');
    // Heard without the photo edge: where each was seen, no bytes.
    const run = await bootState(d, { group: true });
    const [confirmation] = await makeGino(run);
    await fought(run, GINO, 4);
    const answer = await fought(run, RINO, 6);
    expect(guardianMedia(run, RINO)).toMatchObject([{ id: null, kind: 'unknown' }]);
    await run.core.stop();
    // As 0.67 kept it: no guardians.
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.bestiary;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 11 }));
    const photo = (message: string, n: number) => ({
      chat: GROUP,
      message,
      photo: { data: jpeg(n), mime: 'image/jpeg' },
    });
    const back = await bootState(d, {
      at: T0 + 3 * 60 * MIN,
      photos: true,
      given: [photo(confirmation, 7), photo(answer, 9)],
    });
    await back.fetched();
    expect(back.read('bestiary')).toMatchObject([
      {
        name: GINO,
        level: 4,
        author: { username: 'bob' },
        confirmation: { message: confirmation },
        picture: { id: mediaIdOf(jpeg(7)), source: { via: 'confirmation' } },
      },
      { name: RINO, level: 6, fought: { message: answer }, picture: { id: mediaIdOf(jpeg(9)) } },
    ]);
    // Once: the marker is gone, and a start after it reads nothing again.
    expect(fs.readdirSync(docs).some((f) => f.startsWith('bestiary-backfill'))).toBe(false);
    await back.core.stop();
  });

  /** Bob makes Gino in the group, the confirmation's photo `photo`: its message id. */
  const confirmGino = async (run: Run, photo: Uint8Array | string): Promise<string> => {
    const asked = await run.group('bob', '/generaguardiano');
    const confirmation = await run.group(
      'LoreGameBot',
      `Stai per generare il guardiano ${GINO}. Sei sicuro?`,
      {
        replyTo: asked,
        photo: typeof photo === 'string' ? photo : { data: photo, mime: 'image/jpeg' },
      }
    );
    await run.group(
      'LoreGameBot',
      `La tua idea si materializza... hai generato il guardiano ${GINO} [L3]!\n\nHai ottenuto 50₭!`
    );
    await run.fetched();
    return confirmation;
  };
  /** How many times the fetch of `message`'s picture was told failed. */
  const failures = (run: Run, message: string): number =>
    run.printed.filter((l) => l.includes(`(message ${message}): `) && !l.includes('given up'))
      .length;

  it('tries a failed fetch again after 1 min, 10 min, 1 h, 6 h and 24 h, then waits for its next sight (#32)', async () => {
    const run = await bootState(path.join(dir, 'guardian-retries'), { photos: true });
    const confirmation = await confirmGino(run, 'not connected');
    expect(guardianMedia(run, GINO)).toMatchObject([
      { id: null, kind: 'unknown', source: { message: confirmation } },
    ]);
    expect(failures(run, confirmation)).toBe(1);
    for (const [i, delay] of [MIN, 10 * MIN, 60 * MIN, 6 * 60 * MIN, 24 * 60 * MIN].entries()) {
      run.clock.advance(delay - 1);
      await run.fetched();
      expect(failures(run, confirmation)).toBe(i + 1);
      run.clock.advance(1);
      await run.fetched();
      expect(failures(run, confirmation)).toBe(i + 2);
    }
    // The first failure's entry alone, none added by the retries; given up, told once.
    expect(guardianMedia(run, GINO)).toMatchObject([{ kind: 'unknown' }]);
    expect(guardianMedia(run, GINO)).toHaveLength(1);
    expect(run.printed.filter((l) => l.includes('given up until its next sight'))).toHaveLength(1);
    // Fetchable now, but not asked again before its next sight, a fight.
    run.account.givePhoto(GROUP, confirmation, { data: jpeg(7), mime: 'image/jpeg' });
    run.clock.advance(7 * 24 * 60 * MIN);
    await run.fetched();
    expect(failures(run, confirmation)).toBe(6);
    const answer = await fought(run, GINO, 4, jpeg(8));
    await run.fetched();
    expect(guardianMedia(run, GINO)).toMatchObject([
      { kind: 'unknown' },
      { id: mediaIdOf(jpeg(8)), source: { message: answer, via: 'turn' } },
    ]);
    await run.core.stop();
  }, 15_000);

  it('fetches it at a retry once it can, and drops a retry a later sight made needless (#32)', async () => {
    const run = await bootState(path.join(dir, 'guardian-retried'), { photos: true });
    const confirmation = await confirmGino(run, 'not connected');
    run.clock.advance(MIN);
    await run.fetched();
    expect(failures(run, confirmation)).toBe(2);
    run.account.givePhoto(GROUP, confirmation, { data: jpeg(7), mime: 'image/jpeg' });
    run.clock.advance(10 * MIN);
    await run.fetched();
    expect(guardianMedia(run, GINO)).toMatchObject([
      { kind: 'unknown' },
      { id: mediaIdOf(jpeg(7)), source: { message: confirmation, via: 'confirmation' } },
    ]);
    // A fight's picture refused, then another fight's fetched: the first's retry dropped.
    const turn = await run.group('carol', '/lore');
    const refused = await run.group('LoreGameBot', fight(RINO, 6), {
      replyTo: turn,
      photo: 'not connected',
    });
    await run.fetched();
    const answer = await fought(run, RINO, 6, jpeg(9));
    await run.fetched();
    run.clock.advance(2 * 24 * 60 * MIN);
    await run.fetched();
    expect(failures(run, confirmation)).toBe(2);
    expect(failures(run, refused)).toBe(1);
    expect(guardianMedia(run, RINO)).toMatchObject([
      { kind: 'unknown', source: { message: refused } },
      { id: mediaIdOf(jpeg(9)), source: { message: answer } },
    ]);
    await run.core.stop();
  });

  it('asks again at a start for every guardian without a picture, never a player’s (#32)', async () => {
    const d = path.join(dir, 'guardians-asked-again');
    const run = await bootState(d, { photos: true });
    const confirmation = await confirmGino(run, 'not connected');
    const turn = await run.group('carol', '/lore');
    const answer = await run.group('LoreGameBot', fight(RINO, 6), {
      replyTo: turn,
      photo: 'not connected',
    });
    const profile = await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: 'not connected' });
    await run.fetched();
    expect(failures(run, profile)).toBe(1);
    await run.core.stop();
    const photo = (message: string, n: number) => ({
      chat: GROUP,
      message,
      photo: { data: jpeg(n), mime: 'image/jpeg' },
    });
    const back = await bootState(d, {
      at: T0 + 3 * 60 * MIN,
      photos: true,
      given: [photo(confirmation, 7), photo(answer, 9), photo(profile, 21)],
    });
    await back.fetched();
    expect(back.printed.some((l) => l.includes('2 asked for at the start'))).toBe(true);
    expect(guardianMedia(back, GINO)).toMatchObject([
      { kind: 'unknown' },
      { id: mediaIdOf(jpeg(7)), source: { message: confirmation, via: 'confirmation' } },
    ]);
    expect(guardianMedia(back, RINO)).toMatchObject([
      { kind: 'unknown' },
      { id: mediaIdOf(jpeg(9)), source: { message: answer, via: 'turn' } },
    ]);
    // Bob's profile picture waits for his next profile; nothing is retried after a start.
    expect(back.read('profilePicture', { player: 'bob' })).toMatchObject({ picture: null });
    back.clock.advance(2 * 24 * 60 * MIN);
    await back.fetched();
    expect(back.read('profilePicture', { player: 'bob' })).toMatchObject({ picture: null });
    // Pictured, none is asked for at the next start.
    await back.core.stop();
    const third = await bootState(d, { at: T0 + 6 * 60 * MIN, photos: true });
    expect(third.printed.some((l) => l.includes('0 asked for at the start'))).toBe(true);
    await third.core.stop();
  });

  it('adds a guardian a forwarded creation names, with its picture, a fact of its log', async () => {
    const d = path.join(dir, 'guardians-forwarded');
    const run = await bootState(d, { photos: true });
    const NINO = 'Nino il Riccio 🦔';
    const made = '2026-11-05T09:30:00.000Z';
    const nino = {
      name: NINO,
      level: 'L2',
      at: made,
      picture: { data: jpeg(11), mime: 'image/jpeg' },
    };
    // Gino, made in the group and pictured; Rino fought, its answer no photo.
    await makeGino(run, jpeg(7));
    await fought(run, RINO, 6);
    await run.fetched();
    expect(guardianMedia(run, RINO)).toMatchObject([{ kind: 'other' }]);

    expect(run.act('bestiaryForwarded', nino)).toEqual({ ok: true, added: true, pictured: true });
    // Known without a picture: given this one (as JSON carries bytes), its level and times kept.
    const rino = {
      name: RINO,
      level: 'L4',
      at: made,
      picture: { data: { $bytes: Buffer.from(jpeg(12)).toString('base64') }, mime: 'image/jpeg' },
    };
    expect(run.act('bestiaryForwarded', rino)).toEqual({ ok: true, added: false, pictured: true });
    await run.settle();
    // Pictured already, or no picture given: nothing changes, nothing logged.
    for (const again of [
      { ...nino, picture: { data: jpeg(13), mime: 'image/jpeg' } },
      { ...rino, picture: { data: jpeg(14), mime: 'image/jpeg' } },
      { name: GINO, level: 'L3', at: made, picture: { data: jpeg(15), mime: 'image/jpeg' } },
      { name: GINO, level: 'L3', at: made },
    ])
      expect(run.act('bestiaryForwarded', again)).toEqual({
        ok: true,
        added: false,
        pictured: false,
      });
    // Refused, nothing written: no level, no time, no image, bytes not their type.
    expect(run.act('bestiaryForwarded', { ...nino, name: 'Pino', level: 'tre' })).toEqual({
      ok: false,
      error: 'not a level (L<n>)',
    });
    expect(run.act('bestiaryForwarded', { ...nino, name: 'Pino', at: 'ieri' })).toEqual({
      ok: false,
      error: 'not a time',
    });
    const pdf = { data: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d]), mime: 'application/pdf' };
    expect(run.act('bestiaryForwarded', { ...nino, name: 'Pino', picture: pdf })).toMatchObject({
      ok: false,
    });
    const png = { data: jpeg(16), mime: 'image/png' };
    expect(run.act('bestiaryForwarded', { ...nino, name: 'Pino', picture: png })).toMatchObject({
      ok: false,
    });
    await run.settle();

    const source = { chat: '', message: '', via: 'forwarded', at: made };
    expect(run.read('bestiary', { name: NINO })).toEqual([
      expect.objectContaining({
        name: NINO,
        level: 2,
        as_of: made,
        first: made,
        author: null,
        confirmation: null,
        fought: null,
        picture: {
          id: mediaIdOf(jpeg(11)),
          kind: 'image',
          mime: 'image/jpeg',
          width: 32,
          height: 16,
          source,
        },
      }),
    ]);
    expect(run.read('bestiary', { name: RINO })).toMatchObject([
      { level: 6, first: new Date(T0 + MIN).toISOString(), picture: { id: mediaIdOf(jpeg(12)) } },
    ]);
    // Its entries by when each was seen: the forwarded message's, earlier, first.
    expect(guardianMedia(run, RINO)).toMatchObject([{ source }, { kind: 'other' }]);
    expect(guardianMedia(run, GINO)).toMatchObject([{ id: mediaIdOf(jpeg(7)) }]);
    expect(run.read('bestiary')).toHaveLength(3);
    expect(run.read('media', { id: mediaIdOf(jpeg(11)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(11), mime: 'image/jpeg' },
    });
    // The facts logged: each with its picture's entry, never its bytes.
    const facts = run.of('loregame-state.guardianForwarded');
    expect(facts.map((f) => [f['name'], f['level'], f['at'], f['media']])).toEqual([
      [NINO, 'L2', made, expect.objectContaining({ id: mediaIdOf(jpeg(11)), source })],
      [RINO, 'L4', made, expect.objectContaining({ id: mediaIdOf(jpeg(12)), source })],
    ]);
    expect(facts.every((f) => !('picture' in f))).toBe(true);
    await run.core.stop();
    expect(run.act('bestiaryForwarded', { ...nino, name: 'Pino' })).toEqual({
      ok: false,
      error: 'not running',
    });

    // Rebuilt from the log (a history of no event): the facts read back, at their place in it.
    startAt(d, '2026-10-01T00:00:00.000Z');
    const again = await bootState(d, { photos: true });
    await again.settle();
    expect(again.read('bestiary', { name: NINO })).toMatchObject([
      { level: 2, first: made, picture: { id: mediaIdOf(jpeg(11)), source } },
    ]);
    expect(again.read('bestiary', { name: RINO })).toMatchObject([
      { level: 6, picture: { id: mediaIdOf(jpeg(12)) } },
    ]);
    expect(again.read('media', { id: mediaIdOf(jpeg(12)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(12) },
    });
    // Known now: nothing written again.
    expect(again.act('bestiaryForwarded', nino)).toEqual({
      ok: true,
      added: false,
      pictured: false,
    });
    expect(again.of('loregame-state.guardianForwarded')).toEqual([]);
    await again.core.stop();
  });

  it('refuses a guardian made before the season’s start, and keeps one without a picture', async () => {
    const d = path.join(dir, 'guardians-forwarded-season');
    startAt(d, '2026-11-01T00:00:00.000Z');
    const run = await bootState(d, { group: true });
    await run.settle();
    const old = { name: 'Vecchio 🦕', level: 'L9', at: '2026-10-31T23:59:00Z' };
    expect(run.act('bestiaryForwarded', old)).toEqual({ ok: false, error: 'before the season' });
    const lamp = { name: 'Lampo ⚡', level: 'L1', at: '2026-11-02T08:00:00Z' };
    expect(run.act('bestiaryForwarded', lamp)).toEqual({ ok: true, added: true, pictured: false });
    await run.settle();
    expect(run.read('bestiary')).toMatchObject([
      { name: 'Lampo ⚡', level: 1, first: '2026-11-02T08:00:00.000Z', picture: null, media: [] },
    ]);
    expect(run.of('loregame-state.guardianForwarded')).toEqual([
      expect.objectContaining({ ...lamp, t: run.clock.now() }),
    ]);
    expect(run.act('bestiaryForwarded', lamp)).toEqual({ ok: true, added: false, pictured: false });
    await run.core.stop();
  });
});

describe('the players’ profile pictures (#31)', () => {
  const iso = (t: number): string => new Date(t).toISOString();
  const photo = (n: number) => ({ data: jpeg(n), mime: 'image/jpeg' });

  it('keeps a player’s picture as each profile shows it, none included, by username or id', async () => {
    const d = path.join(dir, 'profile-pictures');
    const run = await bootState(d, { photos: true, ids: true });
    // Bob's profile, asked in the group: a photo, his picture.
    const asked = await run.group('alice', '/info bob', { own: true, senderId: OWNER_ID });
    const first = await run.group('LoreGameBot', PROFILE_OF('bob'), {
      replyTo: asked,
      photo: photo(21),
    });
    await run.fetched();
    expect(run.of('loregame.profile').at(-1)).toMatchObject({
      player: { username: 'bob' },
      message: first,
      media: 'photo',
    });
    const seen = {
      id: mediaIdOf(jpeg(21)),
      kind: 'image',
      mime: 'image/jpeg',
      width: 32,
      height: 16,
      source: { chat: GROUP, message: first, via: 'profile', at: iso(T0) },
    };
    expect(run.read('profilePicture', { player: 'bob' })).toEqual({
      player: { username: 'bob' },
      picture: seen,
      as_of: iso(T0),
      seen: iso(T0),
      shown: true,
      media: [seen],
    });
    expect(run.read('media', { id: mediaIdOf(jpeg(21)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(21), mime: 'image/jpeg', width: 32, height: 16 },
    });
    // The same picture, later: one picture, seen later.
    run.clock.advance(10 * MIN);
    const again = await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: photo(21) });
    await run.fetched();
    expect(run.read('profilePicture', { player: 'BOB' })).toMatchObject({
      picture: { id: mediaIdOf(jpeg(21)), source: { message: again } },
      as_of: iso(T0 + 10 * MIN),
      media: [{ source: { message: first } }],
    });
    // Removed: a profile without a picture, none as of it; a link's preview is none (#36).
    run.clock.advance(10 * MIN);
    await run.group('LoreGameBot', PROFILE_OF('bob'), {
      media: { kind: 'preview', url: 'https://example.net/', photo: true },
    });
    expect(run.of('loregame.profile').at(-1)).toMatchObject({ media: null });
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: null,
      as_of: iso(T0 + 20 * MIN),
      seen: iso(T0 + 20 * MIN),
      shown: false,
      media: [{ id: mediaIdOf(jpeg(21)) }],
    });
    // A new one, kept beside the old; one the account cannot fetch, its profile seen alone.
    run.clock.advance(10 * MIN);
    await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: photo(22) });
    await run.fetched();
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: { id: mediaIdOf(jpeg(22)) },
      as_of: iso(T0 + 30 * MIN),
      media: [{ id: mediaIdOf(jpeg(21)) }, { id: mediaIdOf(jpeg(22)) }],
    });
    run.clock.advance(10 * MIN);
    await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: 'MESSAGE_ID_INVALID' });
    await run.fetched();
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: { id: mediaIdOf(jpeg(22)) },
      as_of: iso(T0 + 30 * MIN),
      seen: iso(T0 + 40 * MIN),
      shown: true,
    });
    // Bob seen by his id: his picture follows him there, read by either.
    const turn = await run.group('bob', '/lore', { senderId: '2000' });
    await run.group('LoreGameBot', gain('una pigna [B1]'), { replyTo: turn });
    expect(run.read('profilePicture', { player: '2000' })).toMatchObject({
      player: { id: '2000' },
      picture: { id: mediaIdOf(jpeg(22)) },
    });
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({ player: { id: '2000' } });
    // Unnamed, the owner's: none before a profile of theirs; theirs, without a picture.
    expect(run.read('profilePicture')).toBeNull();
    expect(run.read('profilePicture', { player: 'nobody' })).toBeNull();
    await run.owner('/me');
    await run.bot(PROFILE_OF('alice'));
    expect(run.read('profilePicture')).toMatchObject({
      player: { id: OWNER_ID },
      picture: null,
      shown: false,
    });
    await run.core.stop();
  });

  it('keeps the profile seen, no picture, without the photo edge', async () => {
    const run = await bootState(path.join(dir, 'profile-no-edge'), { group: true });
    await run.group('LoreGameBot', PROFILE_OF('bob'), { media: { kind: 'photo' } });
    await run.fetched();
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: null,
      as_of: null,
      seen: iso(T0),
      shown: true,
      media: [],
    });
    await run.core.stop();
  });

  it('tries a failed fetch again while that profile is their latest (#32)', async () => {
    const run = await bootState(path.join(dir, 'profile-retries'), { photos: true });
    const tries = (message: string): number =>
      run.printed.filter((l) => l.includes(`(message ${message}): `) && !l.includes('given up'))
        .length;
    const first = await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: 'not connected' });
    await run.fetched();
    run.clock.advance(MIN);
    await run.fetched();
    expect(tries(first)).toBe(2);
    // Fetchable at the next retry: their picture as of that profile.
    run.account.givePhoto(GROUP, first, photo(21));
    run.clock.advance(10 * MIN);
    await run.fetched();
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: { id: mediaIdOf(jpeg(21)), source: { message: first } },
      as_of: iso(T0),
      seen: iso(T0),
    });
    // A failed one, then a newer profile without a picture: its retry dropped.
    const second = await run.group('LoreGameBot', PROFILE_OF('bob'), { photo: 'not connected' });
    await run.fetched();
    run.clock.advance(30_000);
    await run.group('LoreGameBot', PROFILE_OF('bob'));
    run.clock.advance(2 * 24 * 60 * MIN);
    await run.fetched();
    expect(tries(second)).toBe(1);
    expect(run.read('profilePicture', { player: 'bob' })).toMatchObject({
      picture: null,
      shown: false,
      media: [{ id: mediaIdOf(jpeg(21)) }],
    });
    await run.core.stop();
  });

  it('adds none to the players of a state kept before 0.69.0', async () => {
    const d = path.join(dir, 'profile-pictures-migration');
    const run = await bootState(d, { group: true });
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.players.bob.picture;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 10 }));
    const again = await bootState(d, { group: true });
    expect(again.read('get', { path: 'players.bob' })).toMatchObject({ turns: 1, picture: null });
    await again.core.stop();
  });
});

describe('who created what (#20)', () => {
  it('keeps each creation with its author, reads it, takes a seed, and amends an author', async () => {
    const d = path.join(dir, 'creations');
    const run = await bootState(d, { group: true, ids: true });
    const asked = await run.group('bob', '/generaoggetto', { senderId: '2000' });
    await run.group('LoreGameBot', "Stai per generare l'oggetto La lampada blu 💡. Sei sicuro?", {
      replyTo: asked,
    });
    const made = await run.group(
      'LoreGameBot',
      'La tua idea si materializza... hai generato La lampada blu 💡 [B2]!'
    );
    const story = await run.group('carol', '/generastoria', { senderId: '3000' });
    await run.group(
      'LoreGameBot',
      'Stai per generare una nuova storia che recita: Un drago dorme.\n\nSei sicuro?',
      { replyTo: story }
    );
    const told = await run.group(
      'LoreGameBot',
      'La tua idea si materializza... hai generato una nuova storia [B1]!'
    );
    const lamp = `${GROUP}/${made}`;
    expect(run.read('creations', { player: 'bob' })).toEqual([
      expect.objectContaining({
        id: lamp,
        kind: 'item',
        name: 'La lampada blu 💡',
        code: 'B2',
        source: 'live',
        author: { player: { id: '2000' }, via: 'seen' },
      }),
    ]);
    expect(run.read('creation', { kind: 'story', text: 'Un drago dorme.' })).toMatchObject({
      id: `${GROUP}/${told}`,
      code: 'B1',
      author: { player: { id: '3000' } },
    });
    expect(run.of('loregame-state.created')).toHaveLength(2);
    // Amended: by its id, the author before kept; a creation never seen added; nothing named, why.
    expect(
      run.act('amendCreation', {
        id: lamp,
        player: { id: '3000' },
        reason: 'a forwarded confirmation',
      })
    ).toEqual({ ok: true, id: lamp });
    await run.settle();
    expect(run.read('creation', { id: lamp })).toMatchObject({
      author: { player: { id: '3000' }, via: 'amended' },
      history: [{ before: { player: { id: '2000' }, via: 'seen' } }],
    });
    expect(run.of('loregame-state.creationAmended')).toMatchObject([
      { id: lamp, before: { id: '2000' } },
    ]);
    expect(
      run.act('amendCreation', {
        kind: 'guardian',
        name: 'Gino',
        player: { id: '2000' },
        reason: 'owner',
        made: '2026-10-01T10:00:00.000Z',
      })
    ).toEqual({ ok: true, id: 'guardian:Gino' });
    expect(run.act('amendCreation', { id: 'nope', player: { id: '1' }, reason: 'x' })).toEqual({
      ok: false,
      error: 'no such creation',
    });
    expect(
      run.act('amendCreation', { kind: 'item', player: { id: '1' }, reason: 'x' })
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('names no creation'),
    });
    await run.core.stop();
    // A seed: the same lamp (its author left amended), Gino seen at last, one more of before.
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const seed = {
      creations: [
        {
          kind: 'item',
          name: 'La lampada blu 💡',
          code: 'B2',
          text: null,
          at: new Date(T0).toISOString(),
          chat: GROUP,
          message: made,
          author: { player: { id: '2000' }, via: 'seen' },
        },
        {
          kind: 'guardian',
          name: 'Gino',
          code: 'L3',
          text: null,
          at: '2026-10-01T10:01:00.000Z',
          chat: GROUP,
          message: '5',
          author: { player: { id: '4000' }, via: 'seen' },
        },
        {
          kind: 'item',
          name: 'Il sasso',
          code: 'B1',
          text: null,
          at: '2026-09-01T10:00:00.000Z',
          chat: GROUP,
          message: '4',
          author: { player: { id: '4000' }, via: 'seen' },
        },
      ],
    };
    fs.writeFileSync(path.join(docs, 'creations-seed.json'), JSON.stringify(seed));
    const again = await bootState(d, { group: true, ids: true });
    await again.settle();
    expect(fs.existsSync(path.join(docs, 'creations-seed.json'))).toBe(false);
    expect(again.read('creation', { id: lamp })).toMatchObject({
      author: { player: { id: '3000' } },
    });
    expect(again.read('creation', { kind: 'guardian', name: 'Gino' })).toMatchObject({
      id: `${GROUP}/5`,
      code: 'L3',
      at: '2026-10-01T10:01:00.000Z',
      author: { player: { id: '2000' }, via: 'amended' },
    });
    expect(again.read('creations', { player: '4000' })).toMatchObject([{ name: 'Il sasso' }]);
    expect(again.of('loregame-state.created')).toEqual([]);
    await again.core.stop();
    // A seed that does not fit stays, and is not taken.
    fs.writeFileSync(path.join(docs, 'creations-seed.json'), JSON.stringify({ creations: 'no' }));
    const third = await bootState(d, { group: true, ids: true });
    await third.settle();
    expect(fs.existsSync(path.join(docs, 'creations-seed.json'))).toBe(true);
    await third.core.stop();
  });

  it('kept by 0.58: the section is added, empty', async () => {
    const d = path.join(dir, 'creations-058');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    delete kept.state.creations;
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 18 }));
    const migrated = await bootState(d);
    expect(migrated.read('creations')).toEqual([]);
    // Not running: an amendment says so.
    await migrated.core.stop();
    expect(
      migrated.act('amendCreation', { id: 'x', player: { id: '1' }, reason: 'owner' })
    ).toEqual({
      ok: false,
      error: 'not running',
    });
  });
});

describe('a rebuild from exports (#21)', () => {
  /** A history: an item made in the group five days before, by a player the log never heard. */
  const historyFile = {
    format: 1,
    version: '0.60.0',
    made: '2026-11-06T11:00:00.000Z',
    since: '2026-10-20T00:00:00.000Z',
    chats: { [GROUP]: { from: T0 - 10 * 1440 * MIN, until: T0 - 1440 * MIN } },
    events: [
      {
        type: 'loregame.generated',
        t: T0 - 5 * 1440 * MIN,
        chat: GROUP,
        player: { id: '4000' },
        owner: false,
        kind: 'item',
        name: 'Il faro',
        code: 'B3',
        text: null,
        answer: '77',
      },
      // An event of a type the state does not apply: left out.
      { type: 'loregame.somethingElse', t: T0 - 5 * 1440 * MIN, chat: GROUP },
    ],
  };

  it('starts empty, reduces the history and its log, and keeps what no message tells', async () => {
    const d = path.join(dir, 'rebuild');
    const run = await bootState(d, { group: true, ids: true });
    await run.turn(lit('un sasso [B1]'));
    expect(
      run.act('amendCreation', {
        kind: 'guardian',
        name: 'Gino',
        player: { id: '2000' },
        reason: 'owner',
        made: '2026-10-01T10:00:00.000Z',
      })
    ).toEqual({ ok: true, id: 'guardian:Gino' });
    expect(
      run.act('amendCreation', { id: 'guardian:Gino', player: { id: '3000' }, reason: 'a proof' })
    ).toEqual({ ok: true, id: 'guardian:Gino' });
    await run.settle();
    await run.core.stop();

    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const stateFile = (): string =>
      fs.readdirSync(docs).find((f) => /^state\.json$/u.test(f)) as string;
    const before = fs.readFileSync(path.join(docs, stateFile()), 'utf8');
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify(historyFile));
    const again = await bootState(d, { group: true, ids: true });
    await again.settle();
    // The history's creation, the log's item, and the amendments again, in order.
    expect(again.read('creation', { kind: 'item', name: 'Il faro' })).toMatchObject({
      id: `${GROUP}/77`,
      author: { player: { id: '4000' }, via: 'seen' },
    });
    expect(again.read('catalogue')).toHaveProperty('un sasso');
    expect(again.read('creation', { kind: 'guardian', name: 'Gino' })).toMatchObject({
      at: '2026-10-01T10:00:00.000Z',
      author: { player: { id: '3000' }, via: 'amended' },
      // Added by an amendment: its first author, then each change.
      history: [{ before: { player: { id: '2000' } }, reason: 'a proof' }],
    });
    // Nothing announced: history, not news. The history taken; the state before kept.
    expect(again.of('loregame-state.created')).toEqual([]);
    expect(again.of('loregame-state.creationAmended')).toEqual([]);
    expect(fs.existsSync(path.join(docs, 'history.json'))).toBe(false);
    expect(fs.readFileSync(path.join(docs, 'state-before-history.json'), 'utf8')).toBe(before);
    const once = again.read('creations');
    await again.core.stop();

    // Again, from the same history: the same creations.
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify(historyFile));
    const twice = await bootState(d, { group: true, ids: true });
    await twice.settle();
    expect(twice.read('creations')).toEqual(once);
    await twice.core.stop();

    // A history that does not fit stays, not taken, and the state is as it was.
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify({ format: 2 }));
    const third = await bootState(d, { group: true, ids: true });
    await third.settle();
    expect(fs.existsSync(path.join(docs, 'history.json'))).toBe(true);
    expect(third.read('creations')).toEqual(once);
    await third.core.stop();
  });
});

describe('a reset of the game (#28)', () => {
  const H = 60 * MIN;
  const iso = (t: number) => new Date(t).toISOString();
  const RESET = 'Reset completato!';
  const STATE = 'loregame-state';
  type Run = Awaited<ReturnType<typeof bootState>>;
  /** Bob's turn at B3, now. */
  const atB3 = async (run: Run): Promise<void> => {
    const bobs = await run.group('bob', '/lore');
    await run.group('LoreGameBot', gain('una pigna [B1]').replace('[B1]\n', '[B3]\n'), {
      replyTo: bobs,
    });
  };
  const stateOf = (run: Run) => run.core.status().find((s) => s.id === STATE)?.state;
  const told = (run: Run) =>
    run.of('core.notice').filter((n) => n['kind'] === 'told' && n['node'] === STATE);
  const docsOf = (d: string) => path.join(d, 'data', 'instances', STATE);

  it('seen live: the start set, the state stale, nothing cleared; the owner told, the node stopped until a rebuild', async () => {
    const d = path.join(dir, 'reset-live');
    startAt(d, '2026-11-06T00:00:00.000Z');
    const run = await bootState(d, { group: true });
    // Before the reset: the owner's sasso, bob at B3.
    await run.turn(lit('un sasso [B1]'));
    await atB3(run);
    run.clock.advance(29 * MIN);
    const at = iso(T0 + H);
    const resetId = await run.group('LoreGameBot', RESET);
    // The start is the reset's, later than the one held; nothing is cleared.
    expect(run.read('get', { path: 'season' })).toEqual({ since: at, stale: true });
    expect(run.read('held')).toEqual({ 'un sasso': 1 });
    expect(run.read('get', { path: 'players.bob.high_water' })).toMatchObject({ code: 'B3' });
    expect(told(run)).toMatchObject([{ text: staleText(at) }]);
    expect(told(run)[0]?.['text']).toContain('lore-history');
    expect(stateOf(run)).toBe('stopped');
    await run.core.stop();

    // The stop is kept across a restart; the parser still logs what it reads.
    const kept = await bootState(d, { group: true, at: T0 + 2 * H });
    expect(stateOf(kept)).toBe('stopped');
    await atB3(kept);
    expect(kept.core.clearStop(STATE)).toBe(true);
    await kept.core.stop();

    // Cleared without a history: the state is still stale, so it stops again, with the same word.
    const again = await bootState(d, { group: true, at: T0 + 3 * H });
    expect(told(again)).toMatchObject([{ text: staleText(at) }]);
    expect(stateOf(again)).toBe('stopped');
    expect(again.core.clearStop(STATE)).toBe(true);
    await again.core.stop();

    // A history of exports that include the reset: its start is the reset's. Its ban before it and
    // the log's events before it are dropped; the state accumulates again from the reset.
    fs.writeFileSync(
      path.join(docsOf(d), 'history.json'),
      JSON.stringify({
        format: 1,
        version: '0.64.0',
        made: iso(T0 + 3 * H),
        since: at,
        chats: { [GROUP]: { from: T0 - H, until: T0 + 3 * H } },
        events: [
          ...(['dave', 'carol'] as const).map((player, i) => ({
            type: 'loregame.ban',
            t: i === 0 ? T0 - 30 * MIN : T0 + 90 * MIN,
            chat: GROUP,
            player: { username: player },
            owner: false,
            until: T0 + 10 * H,
          })),
          { type: 'loregame.reset', t: T0 + H, chat: GROUP, message: resetId },
        ],
      })
    );
    const rebuilt = await bootState(d, { group: true, at: T0 + 4 * H });
    expect(stateOf(rebuilt)).toBe('running');
    expect(told(rebuilt)).toEqual([]);
    expect(rebuilt.read('get', { path: 'season' })).toEqual({ since: at, stale: false });
    expect(rebuilt.read('held')).toEqual({});
    expect(rebuilt.read('get', { path: 'players.bob.steps_seen' })).toEqual({
      B3: { first: iso(T0 + 2 * H), last: iso(T0 + 2 * H) },
    });
    const bans = JSON.stringify(rebuilt.read('get', { path: 'bans' }));
    expect(bans).toContain('carol');
    expect(bans).not.toContain('dave');
    expect(fs.existsSync(path.join(docsOf(d), 'history.json'))).toBe(false);
    await rebuilt.core.stop();
  });

  it('a history of no reset keeps the start the state held; a saved season_start is ignored', async () => {
    const d = path.join(dir, 'reset-none');
    const run = await bootState(d, { group: true });
    run.clock.advance(H);
    const at = iso(T0 + H);
    await run.group('LoreGameBot', RESET);
    expect(stateOf(run)).toBe('stopped');
    expect(run.core.clearStop(STATE)).toBe(true);
    await run.core.stop();
    fs.writeFileSync(
      path.join(docsOf(d), 'history.json'),
      JSON.stringify({ format: 1, version: '0.64.0', made: at, since: null, chats: {}, events: [] })
    );
    const rebuilt = await bootState(d, { group: true, at: T0 + 2 * H });
    expect(stateOf(rebuilt)).toBe('running');
    expect(rebuilt.read('get', { path: 'season' })).toEqual({ since: at, stale: false });
    await rebuilt.core.stop();
    // A config saved by 0.64 that still holds `season_start`, later: the node loads (the schema
    // drops a key it does not know), and the start stays the reset's.
    const config = { season_start: iso(T0 + 2 * H) };
    const later = await bootState(d, { group: true, at: T0 + 3 * H, config });
    expect(stateOf(later)).toBe('running');
    expect(later.read('get', { path: 'season' })).toEqual({ since: at, stale: false });
    await later.core.stop();
  });

  it('replayed, sets the start and stale, and neither stops nor tells', async () => {
    const d = path.join(dir, 'reset-replayed');
    const run = await bootState(d, { group: true });
    run.account.hear({
      chat: GROUP,
      senderUsername: 'LoreGameBot',
      time: T0,
      id: '9',
      text: RESET,
      playback: true,
    });
    await run.settle();
    expect(run.read('get', { path: 'season' })).toEqual({ since: iso(T0), stale: true });
    expect(stateOf(run)).toBe('running');
    expect(told(run)).toEqual([]);
    await run.core.stop();
  });

  it('older than the start the state holds, moves nothing, and stops nothing', async () => {
    const d = path.join(dir, 'reset-older');
    startAt(d, iso(T0 + 2 * H));
    const run = await bootState(d, { group: true });
    await run.group('LoreGameBot', RESET);
    expect(run.read('get', { path: 'season' })).toEqual({ since: iso(T0 + 2 * H), stale: false });
    expect(stateOf(run)).toBe('running');
    expect(told(run)).toEqual([]);
    await run.core.stop();
  });

  it('kept by 0.63: the season is not stale', async () => {
    const d = path.join(dir, 'reset-063');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = docsOf(d);
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    kept.state.season = { since: '2026-11-06T00:00:00.000Z' };
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 14 }));
    const migrated = await bootState(d);
    expect(migrated.read('get', { path: 'season' })).toEqual({
      since: '2026-11-06T00:00:00.000Z',
      stale: false,
    });
    await migrated.core.stop();
  });
});

describe('who discovered what (#22), kept by 0.60', () => {
  it('adds the section, empty: a rebuild from the exports fills it', async () => {
    const d = path.join(dir, 'discoveries-060');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    // Live: the owner's drop, its discovery announced.
    expect(run.of('loregame-state.discovery')).toMatchObject([
      { kind: 'item', name: 'un sasso', via: 'drop' },
    ]);
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    delete kept.state.discoveries;
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 17 }));
    const migrated = await bootState(d);
    // Added empty, then (0.63.0) each item an inventory holds found by its holder: the owner's.
    expect(migrated.read('discoveries')).toMatchObject([
      { kind: 'item', name: 'un sasso', via: 'drop', chat: null, message: null },
    ]);
    expect(migrated.of('loregame-state.discovery')).toEqual([]);
    await migrated.core.stop();
  });
});

describe('an item owned before, kept by 0.62 as found by a later drop', () => {
  it('is found by its earliest owner by the migration to 0.63.0, nothing announced', async () => {
    const d = path.join(dir, 'owned-062');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    const generatore = 'un generatore di oggetti';
    // As 0.62 kept it: the owner bought one on the season's first day, another's drop found it
    // later.
    kept.state.inventory.items[generatore] = {
      qty: 1,
      exact: false,
      date: '2026-11-06T09:00:00.000Z',
      via: 'purchase',
      rarity: 'X',
      tags: ['generatore'],
    };
    kept.state.discoveries.items[generatore] = {
      at: '2026-11-08T15:00:00.000Z',
      by: { id: '2000', name: 'bob' },
      via: 'drop',
      chat: '-1001',
      message: '9',
      place: null,
    };
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 15 }));
    const migrated = await bootState(d);
    expect(migrated.read('discovery', { kind: 'item', name: generatore })).toEqual({
      kind: 'item',
      name: generatore,
      at: '2026-11-06T09:00:00.000Z',
      // The owner's, as the state knows them.
      by: kept.state.owner.player,
      via: 'purchase',
      chat: null,
      message: null,
      place: null,
      // No chat kept, and none of its ownerships in a group: none known.
      group: null,
    });
    // Found by its drop, its first owner's: as it was.
    expect(migrated.read('discovery', { kind: 'item', name: 'un sasso' })).toMatchObject({
      via: 'drop',
      at: kept.state.discoveries.items['un sasso'].at,
    });
    expect(migrated.of('loregame-state.discovery')).toEqual([]);
    await migrated.core.stop();
  });
});

describe("an item's first ownership in a group chat", () => {
  const DM = '@LoreGameBot';
  const iso = (t: number) => new Date(t).toISOString();

  it('is none for one found in private until its first in the group, kept across a rebuild from the log and the exports', async () => {
    const d = path.join(dir, 'group-ownership');
    const run = await bootState(d, { group: true });
    const item = 'una conchiglia';
    const found = iso(run.clock.now());
    // The owner's, in private: no group ownership yet.
    await run.turn(lit(`${item} [B1]`));
    expect(run.read('discovery', { kind: 'item', name: item })).toMatchObject({
      at: found,
      chat: DM,
      via: 'drop',
      group: null,
    });
    // bob's drop in the group: its first there; dave's later moves nothing, and nothing is news.
    const bobAt = iso(run.clock.now());
    const bobs = await run.group('bob', '/lore');
    const answer = await run.group('LoreGameBot', gain(`${item} [B1]`), { replyTo: bobs });
    run.clock.advance(MIN);
    const daves = await run.group('dave', '/lore');
    await run.group('LoreGameBot', gain(`${item} [B1]`), { replyTo: daves });
    const bobsOwnership = {
      at: bobAt,
      by: { username: 'bob' },
      via: 'drop',
      chat: GROUP,
      message: answer,
    };
    expect(run.read('discovery', { kind: 'item', name: item })).toMatchObject({
      at: found,
      chat: DM,
      group: bobsOwnership,
    });
    // A discovery in the group: itself.
    run.clock.advance(MIN);
    const carols = await run.group('carol', '/lore');
    const hers = await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: carols });
    const {
      kind: _,
      name: __,
      group,
      ...own
    } = run.read('discovery', {
      kind: 'item',
      name: 'un sasso',
    }) as Record<string, unknown>;
    expect(own).toMatchObject({ chat: GROUP, message: hers });
    expect(group).toEqual(own);
    expect(run.read('discoveries', { kind: 'item' })).toMatchObject([
      { name: item, group: bobsOwnership },
      { name: 'un sasso', group: own },
    ]);
    expect(run.of('loregame-state.discovery')).toMatchObject([
      { name: item, group: null },
      { name: 'un sasso', group: own },
    ]);
    const bobsTurn = run.of('loregame.playerTurn').find((e) => e['answer'] === answer);
    await run.core.stop();

    // A rebuild from the log and the exports, which hold erin's drop in the group, earlier than
    // bob's, a message the log never read: hers is its first ownership there.
    const erinAt = Date.parse(found) + 10 * MIN;
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const history = {
      format: 1,
      version: '0.76.0',
      made: iso(erinAt + 60 * MIN),
      since: '2026-11-01T00:00:00.000Z',
      chats: { [GROUP]: { from: erinAt - MIN, until: erinAt + MIN } },
      events: [
        { ...bobsTurn, t: erinAt, player: { username: 'erin' }, message: '70', answer: '71' },
      ],
    };
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify(history));
    const again = await bootState(d, { group: true, at: Date.parse(found) + 3 * 60 * MIN });
    await again.settle();
    const erins = {
      at: iso(erinAt),
      by: { username: 'erin' },
      via: 'drop',
      chat: GROUP,
      message: '71',
    };
    expect(again.read('discovery', { kind: 'item', name: item })).toMatchObject({
      at: found,
      chat: DM,
      group: erins,
    });
    expect(again.read('discovery', { kind: 'item', name: 'un sasso' })).toMatchObject({
      group: own,
    });
    // History, not news.
    expect(again.of('loregame-state.discovery')).toEqual([]);
    await again.core.stop();
  });

  it('is given, by the migration to 0.76.0, to each discovery kept without one', async () => {
    const d = path.join(dir, 'group-migration');
    const run = await bootState(d, { group: true });
    // The owner's, in private: one later crafted in the group, one never seen there.
    const found = iso(run.clock.now());
    await run.turn(lit('una conchiglia [B1]'));
    await run.turn(lit('un vaso [B1]'));
    // bob's, in the group.
    const bobs = await run.group('bob', '/lore');
    const answer = await run.group('LoreGameBot', gain('un sasso [B1]'), { replyTo: bobs });
    await run.settle();
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    // As 0.75.0 kept it: no `group`; a recipe's first craft in the group gave the conchiglia.
    for (const x of Object.values(kept.state.discoveries.items) as Record<string, unknown>[])
      delete x['group'];
    const crafted = iso(Date.parse(found) + 90 * MIN);
    kept.state.discoveries.recipes['La zuppa'] = {
      at: crafted,
      by: { username: 'carol' },
      chat: GROUP,
      message: '88',
      place: null,
      recipe: 'La zuppa',
      item: 'una conchiglia',
      rarity: 'L1',
      story: null,
    };
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    fs.writeFileSync(path.join(docs, 'state-before-history.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 7 }));
    const again = await bootState(d, { group: true });
    const read = (name: string) =>
      again.read('discovery', { kind: 'item', name }) as Record<string, unknown>;
    expect(read('un sasso')).toMatchObject({
      chat: GROUP,
      message: answer,
      group: { chat: GROUP, message: answer, via: 'drop', by: { username: 'bob' } },
    });
    expect(read('una conchiglia')).toMatchObject({
      at: found,
      chat: DM,
      group: { at: crafted, by: { username: 'carol' }, via: 'craft', chat: GROUP, message: '88' },
    });
    expect(read('un vaso')).toMatchObject({ chat: DM, group: null });
    // The state kept before a rebuild, given it as the state is; nothing announced.
    const before = JSON.parse(
      fs.readFileSync(path.join(docs, 'state-before-history.json'), 'utf8')
    );
    expect(before.state.discoveries).toEqual(again.read('get', { path: 'discoveries' }));
    expect(again.of('loregame-state.discovery')).toEqual([]);
    await again.core.stop();
  });
});

describe('a recipe created in the group, read through the parser (#24)', () => {
  it('is a creation of its preview’s author, edited, at its outcome; the item it gives too', async () => {
    const run = await bootState(path.join(dir, 'recipe-created'), { group: true, ids: true });
    const asked = await run.group('bob', '/generaricetta', { senderId: '2000' });
    const preview = (story: string) =>
      [
        '/ricetta La zuppa 🍲',
        '',
        '@bob, prendi in mano:',
        '- una pentola [B1] x1',
        '- una rapa [B1] x1',
        '- un mestolo [B1] x1',
        '',
        story,
        '',
        'Ottieni: 1x Il brodo cosmico 🍲 [L2]!',
        '',
        'Costo: 60₭',
      ].join('\n');
    const id = await run.group('LoreGameBot', preview('e mescoli.'), { replyTo: asked });
    // Edited while its buttons are pressed: the last version counts.
    await run.edit(id, preview('e mescoli piano.'), { replyTo: asked, time: run.clock.now() });
    run.clock.advance(MIN);
    await run.group(
      'LoreGameBot',
      'La tua idea si materializza... hai creato la ricetta La zuppa 🍲! Hai consumato 60₭.'
    );
    expect(run.of('loregame.generated')).toMatchObject([
      {
        kind: 'recipe',
        name: 'La zuppa 🍲',
        player: { id: '2000' },
        text: 'e mescoli piano.',
        cost: 60,
      },
    ]);
    expect(run.read('creation', { kind: 'recipe', name: 'La zuppa 🍲' })).toMatchObject({
      code: 'L2',
      gives: 'Il brodo cosmico 🍲',
      text: 'e mescoli piano.',
      author: { player: { id: '2000' } },
    });
    await run.core.stop();
  });
});

// A generator's flow (#27): the bot's own words, the names invented.
const ITEM_PROMPT = "Inserisci il nome dell'oggetto.";
const ITEM_CONFIRM =
  "Stai per generare l'oggetto una pigna per la stagione Il Bosco Inventato ⛅️ [B1]. Sei sicuro?";
const FLOW_WHY = 'the owner is in a /genera… flow';
const ITEM_PICKER = 'Seleziona una stagione.\nAttualmente selezionata: Il Bosco Inventato ⛅️ [B1].';

describe('a generator’s flow (#27)', () => {
  it('holds every command while the owner is in one, with no end, and lifts it when it closes', async () => {
    const run = await bootState(path.join(dir, 'flow-a'));
    expect(run.read('get', { path: 'owner.flow' })).toBeNull();
    await run.owner('/generaoggetto');
    await run.bot(ITEM_PROMPT);
    expect(run.of('loregame.flow')).toMatchObject([
      {
        chat: '@LoreGameBot',
        player: { username: 'alice' },
        owner: true,
        open: true,
        flow: 'item',
        step: 'prompt',
      },
    ]);
    expect(run.read('get', { path: 'owner.flow' })).toEqual({
      flow: 'item',
      since: new Date(T0).toISOString(),
      chat: '@LoreGameBot',
    });
    for (const r of Object.values(run.ready())) {
      expect(r).toMatchObject({ ready: false, why: FLOW_WHY });
      expect(r).not.toHaveProperty('until');
    }
    // Hours later, still held: no cap.
    run.clock.advance(6 * 60 * MIN);
    expect(run.ready()['/lore']).toMatchObject({ ready: false, why: FLOW_WHY });
    // Each step is no news; the confirmation closes it.
    await run.owner('una pigna');
    await run.bot(ITEM_CONFIRM);
    expect(run.of('loregame.flow').map((e) => [e['open'], e['step']])).toEqual([
      [true, 'prompt'],
      [false, 'confirmation'],
    ]);
    expect(run.read('get', { path: 'owner.flow' })).toBeNull();
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    await run.core.stop();
  });

  it('keeps every player’s, and holds the owner reopened in the group by a stuck picker', async () => {
    const run = await bootState(path.join(dir, 'flow-b'), { group: true });
    await run.group('bob', '/generaricetta');
    await run.group(
      'LoreGameBot',
      'Seleziona ingredienti per la ricetta\nSelezionati: 0/7 (minimo 3)'
    );
    expect(run.read('get', { path: 'players.bob.flow' })).toEqual({
      flow: 'recipe',
      since: new Date(T0).toISOString(),
      chat: GROUP,
    });
    // Another's flow holds nothing of the owner's.
    expect(run.ready()['/lore']).toMatchObject({ ready: true });
    await run.group('LoreGameBot', 'Operazione annullata.');
    expect(run.read('get', { path: 'players.bob.flow' })).toBeNull();
    // The owner's message in the group, the only one just before a picker's refusal replying to
    // nothing: their flow reopened.
    run.clock.advance(MIN);
    await run.group('', 'ciao', { own: true });
    await run.group('LoreGameBot', 'Usa i bottoni qui sopra per selezionare gli ingredienti.');
    expect(run.of('loregame.flow').at(-1)).toMatchObject({
      owner: true,
      open: true,
      flow: 'recipe',
      step: 'retry',
      chat: GROUP,
    });
    expect(run.ready()['/lore']).toMatchObject({ ready: false, why: FLOW_WHY });
    // Any command of theirs answered as one: free.
    const lore = await run.group('', '/lore@LoreGameBot', { own: true });
    await run.group(
      'LoreGameBot',
      'Lore - Il Bosco Inventato ⛅️ [B1]\n\nUna storia.\nHai ottenuto un sasso [B1]!',
      { replyTo: lore }
    );
    expect(run.of('loregame.flow').at(-1)).toMatchObject({ owner: true, open: false, step: null });
    expect(run.read('get', { path: 'owner.flow' })).toBeNull();
    await run.core.stop();
  });

  it('applies a replayed one as state, and keeps the flows across a restart', async () => {
    const d = path.join(dir, 'flow-c');
    const run = await bootState(d);
    await run.owner('/generastoria');
    await run.bot('Inserisci il testo della storia.', { playback: true });
    expect(run.of('loregame.flow')).toMatchObject([{ open: true, flow: 'story', playback: true }]);
    expect(run.ready()['/lore']).toMatchObject({ ready: false, why: FLOW_WHY });
    await run.core.stop();
    const again = await bootState(d, { at: T0 + 30 * MIN });
    expect(again.ready()['/lore']).toMatchObject({ ready: false, why: FLOW_WHY });
    // The parser knew it open: its cancel is news.
    await again.bot('Operazione annullata.');
    expect(again.of('loregame.flow')).toMatchObject([
      { open: false, flow: 'story', step: 'cancel' },
    ]);
    expect(again.ready()['/lore']).toMatchObject({ ready: true });
    await again.core.stop();
  });

  it('counts no command of the owner’s as sent while their flow waits for input, but after it', async () => {
    const run = await bootState(path.join(dir, 'flow-input-a'));
    const sent = () => run.of('loregame.sent').map((e) => e['command']);
    await run.owner('/generaoggetto');
    await run.bot(ITEM_PROMPT);
    const before = sent();
    // At the prompt, a command is the item's name: no turn sent, none answered.
    await run.owner('/avventura');
    await run.bot(`${ITEM_PICKER}\nPagina 1/2`);
    expect(sent()).toEqual(before);
    // At the picker, refused: its input too.
    await run.owner('/lore');
    await run.bot('Usa i bottoni qui sopra per selezionare la stagione.');
    expect(sent()).toEqual(before);
    expect(run.of('loregame.turn')).toEqual([]);
    // After the confirmation the bot answers commands as commands: a turn again.
    await run.bot(ITEM_CONFIRM);
    await run.owner('/lore');
    expect(sent()).toEqual([...before, '/lore']);
    expect(run.of('loregame.sent').at(-1)).toMatchObject({ byHand: true });
    await run.core.stop();
  });

  it('takes the owner’s command in the group as their private flow’s input, a player’s send too', async () => {
    const run = await bootState(path.join(dir, 'flow-input-b'), { group: true });
    await run.owner('/generaoggetto');
    await run.bot(ITEM_PROMPT);
    // As live: typed in the group, the command becomes the name; the picker follows in private.
    await run.group('', '/avventura', { own: true });
    await run.bot(ITEM_PICKER);
    // An /accumulo of theirs at the picker waits for no answer: the next one, of its own, is the
    // player's who asked after them.
    await run.group('', '/acc', { own: true });
    await run.group('bob', '/acc');
    await run.group('LoreGameBot', USED);
    expect(run.of('loregame.playerAccumulo')).toMatchObject([
      { player: { username: 'bob' }, owner: false },
    ]);
    expect(run.of('loregame.accumulo')).toEqual([]);
    // A player's send, which the hold should have stopped: its input as well.
    const r = await run.core.controls.act('loregame', 'sent', {
      chat: GROUP,
      id: 'sent-1',
      t: run.clock.now(),
      command: '/lore',
    });
    expect(r).not.toHaveProperty('error');
    expect(run.of('loregame.sent')).toEqual([]);
    // Closed; another player's flow waiting changes nothing of the owner's commands.
    await run.bot('Operazione annullata.');
    const bobs = await run.group('bob', '/generaoggetto');
    await run.group('LoreGameBot', ITEM_PROMPT, { replyTo: bobs });
    expect(run.read('get', { path: 'players.bob.flow' })).toMatchObject({ flow: 'item' });
    await run.group('', '/lore@LoreGameBot', { own: true });
    expect(run.of('loregame.sent')).toMatchObject([{ command: '/lore', byHand: true }]);
    await run.core.stop();
  });

  it('kept by 0.65: no flow open, the owner’s nor any player’s', async () => {
    const d = path.join(dir, 'flow-065');
    const run = await bootState(d, { group: true });
    const bob = await run.group('bob', '/lore');
    await run.group(
      'LoreGameBot',
      'Lore - Il Bosco Inventato ⛅️ [B1]\n\nUna storia.\nHai ottenuto un sasso [B1]!',
      { replyTo: bob }
    );
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    delete kept.state.owner.flow;
    for (const p of Object.values(kept.state.players) as Record<string, unknown>[])
      delete p['flow'];
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 13 }));
    const migrated = await bootState(d, { group: true });
    expect(migrated.read('get', { path: 'owner.flow' })).toBeNull();
    expect(migrated.read('get', { path: 'players.bob.flow' })).toBeNull();
    await migrated.core.stop();
  });
});

describe('the migration to 0.67.0: every player by reference', () => {
  it('names each person by their id where the state knows it, else their username alone', () => {
    const old = {
      owner: { as_of: null, name: 'alice', id: '1000', flow: null },
      // As a store reads it: `__proto__` an own key, like any other.
      players: JSON.parse(
        '{"2000":{"name":"Bob","turns":1},"carol":{"name":"carol","turns":2},"__proto__":{"name":null,"turns":0}}'
      ) as Record<string, unknown>,
      bans: { bob: { until: null, since: 'x' }, carol: { until: null, since: 'x' } },
      shop: { day: null, bought: { BOB: ['una pigna'], '2000': ['un sasso'], erin: [] } },
      market: {
        companies: {
          'pinco-spa': {
            name: 'Pinco Spa',
            page: {
              leader: 'bob',
              members: [{ player: 'bob' }, { player: 'erin' }],
            },
          },
          'tizio-srl': { name: 'Tizio Srl', page: null },
        },
      },
      market_history: { gone: { x: { name: 'X', page: { leader: 'alice' } } } },
      creations: {
        a: {
          author: { id: null, name: 'bob', via: 'seen' },
          history: [{ before: { id: '3000', name: 'carol' }, at: 'x', reason: 'r' }],
        },
        b: { author: { id: null, name: null, via: 'seen' } },
      },
      discoveries: {
        items: {
          'un sasso': { by: { id: null, name: 'erin' } },
          'una pigna': { by: { id: '2000', name: 'bob' } },
          'un ramo': { by: { player: 'kept' } },
          'un faro': { by: null },
        },
        recipes: { 'La zuppa': { by: { id: null, name: 'ALICE' } } },
      },
    };
    // The migrated document, read as a test reads JSON: by path.
    const s = JSON.parse(JSON.stringify(withPlayerRefs(old)));
    expect(s['owner']).toEqual({ as_of: null, player: { id: '1000' }, flow: null });
    expect(s['players']['2000']).toEqual({ turns: 1 });
    expect(s['players']['carol']).toEqual({ turns: 2 });
    expect(Object.keys(s['players'])).toContain('__proto__');
    // A username the state knows the id of: by the id; else as it was.
    expect(Object.keys(s['bans'])).toEqual(['2000', 'carol']);
    expect(s['shop']['bought']).toEqual({ BOB: ['una pigna'], '2000': ['un sasso'], erin: [] });
    expect(s['market']['companies']['pinco-spa']['page']).toEqual({
      leader: { id: '2000' },
      members: [{ player: { id: '2000' } }, { player: { username: 'erin' } }],
    });
    expect(s['market']['companies']['tizio-srl']['page']).toBeNull();
    expect(s['market_history']['gone']['x']['page']['leader']).toEqual({ id: '1000' });
    expect(s['creations']['a']).toEqual({
      author: { player: { id: '2000' }, via: 'seen' },
      history: [{ before: { player: { id: '3000' } }, at: 'x', reason: 'r' }],
    });
    expect(s['creations']['b']['author']).toEqual({ player: null, via: 'seen' });
    expect(s['discoveries']['items']).toEqual({
      'un sasso': { by: { username: 'erin' } },
      'una pigna': { by: { id: '2000' } },
      'un ramo': { by: { player: 'kept' } },
      'un faro': { by: null },
    });
    expect(s['discoveries']['recipes']['La zuppa']['by']).toEqual({ id: '1000' });
    // A state with no sections to name: as it is, by reference where it can.
    expect(withPlayerRefs({ owner: { as_of: null, name: null, id: null } })).toMatchObject({
      owner: { player: null },
      players: {},
    });
    // Already by reference: as it is.
    const now = initialState() as unknown as Record<string, unknown>;
    expect(withPlayerRefs(now)['owner']).toEqual(now['owner']);
  });

  it('translates a creations seed waiting in the store, and the state kept before a rebuild', async () => {
    const d = path.join(dir, 'refs-seed');
    const run = await bootState(d);
    await run.turn(gain('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const file = fs.readdirSync(docs).find((f) => f.startsWith('state')) as string;
    const kept = JSON.parse(fs.readFileSync(path.join(docs, file), 'utf8'));
    kept.state.owner = { as_of: null, name: 'alice', id: null, flow: null };
    fs.writeFileSync(path.join(docs, file), JSON.stringify(kept));
    fs.writeFileSync(
      path.join(docs, 'state-before-history.json'),
      JSON.stringify({ state: { owner: { as_of: null, name: null, id: '1000', flow: null } } })
    );
    fs.writeFileSync(
      path.join(docs, 'creations-seed.json'),
      JSON.stringify({
        creations: [
          {
            kind: 'item',
            name: 'Il sasso',
            code: 'B1',
            text: null,
            at: new Date(T0).toISOString(),
            chat: GROUP,
            message: '4',
            author: { id: '4000', name: null, via: 'seen' },
          },
        ],
      })
    );
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 12 }));
    const again = await bootState(d);
    await again.settle();
    expect(again.read('get', { path: 'owner.player' })).toEqual({ username: 'alice' });
    expect(again.read('creations', { player: '4000' })).toMatchObject([{ name: 'Il sasso' }]);
    const before = JSON.parse(
      fs.readFileSync(path.join(docs, 'state-before-history.json'), 'utf8')
    );
    expect(before.state.owner).toEqual({ as_of: null, player: { id: '1000' }, flow: null });
    await again.core.stop();
  });
});

describe('a player named by a query, at query time', () => {
  const people = (known: Record<string, string>) => ({
    person: (x: string) =>
      Object.hasOwn(known, x) ? { id: known[x] as string, seen: 0 } : undefined,
  });
  it('is the id the people directory gives a username, unless the state keeps them by it', () => {
    const s = {
      ...initialState(),
      owner: { as_of: null, player: { username: 'alice' }, flow: null },
      players: { carol: initialPlayer('x'), '2000': initialPlayer('x') },
    };
    const dir = people({ bob: '2000', carol: '3000', alice: '1000' });
    expect(resolvedWho(s, 'bob', dir)).toBe('2000');
    // Kept by the username still (not identified yet): asked by it.
    expect(resolvedWho(s, 'Carol', dir)).toBe('Carol');
    expect(resolvedWho(s, 'alice', dir)).toBe('alice');
    // An id, or a username no one knows: as it is.
    expect(resolvedWho(s, '2000', dir)).toBe('2000');
    expect(resolvedWho(s, 'zed', dir)).toBe('zed');
  });

  it('takes an amendment by reference: never both, never neither', () => {
    const ok = { id: 'x', reason: 'r' };
    expect(amendInput.safeParse({ ...ok, player: { id: '2000' } }).success).toBe(true);
    expect(amendInput.safeParse({ ...ok, player: { username: 'bob' } }).success).toBe(true);
    expect(amendInput.safeParse({ ...ok, player: { id: '2000', username: 'bob' } }).success).toBe(
      false
    );
    expect(amendInput.safeParse({ ...ok, playerId: '2000' }).success).toBe(false);
    expect(idsIn({ player: { id: '1' }, to: { username: 'b' }, leader: { id: '2' } })).toEqual([
      '1',
      '2',
    ]);
    expect(idsIn({ members: [{ player: { id: '3' } }, { player: null }] })).toEqual(['3']);
  });
});

describe("the parser's own stores, each player by their key (game-bots 0.67.1)", () => {
  it('keeps a ban and a flow by id, moves one kept by username to it, and publishes the same', async () => {
    const d = path.join(dir, 'parser-keys');
    const run = await bootState(d, { group: true, ids: true });
    const parserDoc = (name: string): unknown =>
      JSON.parse(
        fs.readFileSync(path.join(d, 'data', 'instances', 'loregame', `${name}.json`), 'utf8')
      );
    // Bob, seen with his id: his ban kept by it.
    const bobs = await run.group('bob', '/lore', { senderId: '2000' });
    await run.group('LoreGameBot', BAN, { replyTo: bobs });
    expect(parserDoc('bans')).toEqual({ bans: [['2000', BAN_END]] });
    expect(run.of('loregame.ban').at(-1)).toMatchObject({ player: { id: '2000' } });
    // The owner's flow, under the account's id.
    await run.owner('/generaoggetto');
    await run.bot(ITEM_PROMPT);
    expect(parserDoc('flows')).toMatchObject({ flows: [{ player: OWNER_ID, owner: true }] });
    expect(run.of('loregame.flow').at(-1)).toMatchObject({ player: { id: OWNER_ID } });
    await run.core.stop();
    // As 0.67.0 kept them: by username. Carol, whose id the directory learns, moves to it.
    const docs = path.join(d, 'data', 'instances', 'loregame');
    fs.writeFileSync(
      path.join(docs, 'bans.json'),
      JSON.stringify({
        bans: [
          ['carol', BAN_END],
          ['bob', BAN_END],
        ],
      })
    );
    const again = await bootState(d, { group: true, ids: true });
    await again.group('carol', 'ciao a tutti', { senderId: '3000' });
    const bans = (parserDoc('bans') as { bans: [string, number][] }).bans;
    expect(bans.map(([k]) => k).sort()).toEqual(['3000', 'bob']);
    // Her ban, served again: lifted, by her id.
    const carols = await again.group('carol', '/lore', { senderId: '3000' });
    await again.group('LoreGameBot', 'Storia\nHai ottenuto un sasso [B1]!', { replyTo: carols });
    expect(again.of('loregame.unban')).toMatchObject([{ player: { id: '3000' } }]);
    await again.core.stop();
  });
});

describe('the pictures of the items made usable (#33)', () => {
  type Run = Awaited<ReturnType<typeof bootState>>;
  const BOX =
    'bob, apri lo scatolone 📦 e trovi:\n> una pigna parlante [B3] [usabile]\n> un pesce rosso [B1] [usabile]\n> un pesce rosso grande [B2] [usabile]';
  const told = (run: Run) =>
    run.of('core.notice').filter((n) => n['kind'] === 'told' && n['node'] === 'loregame-state');
  const pictures = (run: Run, item?: string) =>
    run.read('itemPictures', item === undefined ? {} : { item }) as {
      item: string;
      use: { player: unknown; picture: { id: string | null } } | null;
      creation: { player: unknown; picture: { id: string | null } } | null;
      pictures: {
        picture: { id: string | null; kind: string; source: { message: string; via: string } };
      }[];
    }[];
  /** Bob's `/usa` of `typed` in the group, answered with `photo` (or `media`): the answer's id. */
  const used = async (
    run: Run,
    typed: string,
    m: { photo?: Uint8Array | string; media?: 'animation' | 'audio' }
  ) => {
    const command = await run.group('bob', `/usa@LoreGameBot ${typed}`);
    const photo =
      typeof m.photo === 'string'
        ? m.photo
        : m.photo === undefined
          ? undefined
          : { data: m.photo, mime: 'image/jpeg' };
    return run.group('LoreGameBot', '', {
      replyTo: command,
      ...(photo === undefined ? {} : { photo }),
      ...(m.media === undefined ? {} : { media: { kind: m.media } }),
    });
  };

  it('keeps a /usa’s photo, its latest version, of the one usable item its text names', async () => {
    const run = await bootState(path.join(dir, 'item-uses'), { photos: true });
    const box = await run.group('bob', '/usa@LoreGameBot scatolone');
    await run.group('LoreGameBot', BOX, { replyTo: box });
    const answer = await used(run, 'pigna', { photo: jpeg(1) });
    await run.fetched();
    expect(run.of('loregame.usePicture')).toMatchObject([
      { player: { username: 'bob' }, owner: false, typed: 'pigna', answer, media: 'photo' },
    ]);
    expect(pictures(run)).toMatchObject([
      {
        item: 'una pigna parlante',
        use: { player: { username: 'bob' }, picture: { id: mediaIdOf(jpeg(1)) } },
        creation: null,
      },
    ]);
    expect(run.read('media', { id: mediaIdOf(jpeg(1)) })).toMatchObject({
      ok: true,
      media: { data: jpeg(1) },
    });
    // Edited: its latest version, in place of the one before.
    run.account.givePhoto(GROUP, answer, { data: jpeg(2), mime: 'image/jpeg' });
    run.clock.advance(5000);
    run.account.hearEdit({
      chat: GROUP,
      senderUsername: 'LoreGameBot',
      time: run.clock.now() - 5000,
      id: answer,
      text: '',
      replyTo: String(Number(answer) - 1),
      media: { kind: 'photo' },
      edited: run.clock.now(),
    });
    await run.settle();
    await run.fetched();
    expect(run.of('loregame.usePicture')).toMatchObject([{ answer }, { answer, edited: true }]);
    expect(pictures(run)[0]?.pictures).toMatchObject([
      { picture: { id: mediaIdOf(jpeg(2)), source: { message: answer, via: 'use' } } },
    ]);
    // Text that names several, or none: nothing kept, the owner told.
    await used(run, 'pesce', { photo: jpeg(3) });
    await used(run, 'sasso', { photo: jpeg(4) });
    // A GIF: kept as such, told; an audio, nothing.
    const gif = await used(run, 'pesce rosso grande', { media: 'animation' });
    await used(run, 'pigna', { media: 'audio' });
    await run.fetched();
    expect(told(run).map((n) => n['text'])).toEqual([
      unmatchedText('pesce', ['un pesce rosso', 'un pesce rosso grande']),
      unmatchedText('sasso', []),
      unfetchableText('un pesce rosso grande', 'use', 'animation'),
    ]);
    expect(pictures(run, 'un pesce rosso grande')).toMatchObject([
      { use: null, pictures: [{ picture: { id: null, kind: 'other', source: { message: gif } } }] },
    ]);
    expect(pictures(run).map((p) => p.item)).toEqual([
      'un pesce rosso grande',
      'una pigna parlante',
    ]);
    await run.core.stop();
  });

  it('keeps a failed fetch as unknown, then the photo once a retry fetches it; no photo, other', async () => {
    const run = await bootState(path.join(dir, 'item-retries'), { photos: true });
    const box = await run.group('bob', '/usa@LoreGameBot scatolone');
    await run.group('LoreGameBot', BOX, { replyTo: box });
    const answer = await used(run, 'pigna', { photo: 'not connected' });
    await run.fetched();
    expect(pictures(run)[0]?.pictures).toMatchObject([{ picture: { kind: 'unknown' } }]);
    run.account.givePhoto(GROUP, answer, { data: jpeg(5), mime: 'image/jpeg' });
    run.clock.advance(MIN);
    await run.fetched();
    expect(pictures(run)[0]).toMatchObject({
      use: { picture: { id: mediaIdOf(jpeg(5)) } },
      pictures: [{ picture: { id: mediaIdOf(jpeg(5)) } }],
    });
    // A photo answer the account finds no photo in: other, told.
    const command = await run.group('bob', '/usa@LoreGameBot un pesce rosso');
    await run.group('LoreGameBot', '', { replyTo: command, media: { kind: 'photo' } });
    await run.fetched();
    expect(pictures(run, 'un pesce rosso')[0]?.pictures).toMatchObject([
      { picture: { kind: 'other' } },
    ]);
    expect(told(run).map((n) => n['text'])).toEqual([
      unfetchableText('un pesce rosso', 'use', 'photo'),
    ]);
    await run.core.stop();
  });

  it('keeps a /usa’s picture shown through a link preview, with its URL (#36)', async () => {
    const run = await bootState(path.join(dir, 'item-previews'), { photos: true });
    const box = await run.group('bob', '/usa@LoreGameBot scatolone');
    await run.group('LoreGameBot', BOX, { replyTo: box });
    const URL_A = 'https://example.net/pigna-a.jpg';
    const URL_B = 'https://example.net/pigna-b.jpg';
    /**
     * Bob's `/usa` of `typed`, answered with a text and a link preview (`media`): as the bot does, a
     * message of its own in the same second (#37); `reply`, a reply to the command.
     */
    const previewed = async (
      typed: string,
      media: InboundMedia,
      photo?: Uint8Array,
      reply = false
    ) => {
      const command = await run.group('bob', `/usa@LoreGameBot ${typed}`);
      const before = run.all().length;
      const answer = await run.group('LoreGameBot', '​La pigna ti guarda.', {
        ...(reply ? { replyTo: command } : {}),
        media,
        ...(photo === undefined ? {} : { photo: { data: photo, mime: 'image/jpeg' } }),
      });
      // Read as nothing but the use: no other answer, no turn, no level-up.
      const published = run
        .all()
        .slice(before)
        .map((e) => e.type);
      expect(published.filter((t) => t.startsWith('loregame.') && t !== 'loregame.events')).toEqual(
        media.photo === true || media.pending === true ? ['loregame.usePicture'] : []
      );
      return answer;
    };
    const first = await previewed('pigna', { kind: 'preview', url: URL_A, photo: true }, jpeg(31));
    await run.fetched();
    // A photo use, unchanged: no URL.
    const photo = await used(run, 'pigna', { photo: jpeg(32) });
    await run.fetched();
    // Another use, another picture, through another URL; a reply to the command, paired by it.
    const second = await previewed(
      'pigna',
      { kind: 'preview', url: URL_B, photo: true },
      jpeg(33),
      true
    );
    await run.fetched();
    // A preview without a picture: no picture, as a text; no one told.
    await previewed('pigna', { kind: 'preview', url: URL_A, photo: false });
    await run.fetched();
    expect(run.of('loregame.usePicture')).toMatchObject([
      { answer: first, media: 'preview', url: URL_A },
      { answer: photo, media: 'photo' },
      { answer: second, media: 'preview', url: URL_B },
    ]);
    expect(run.of('loregame.usePicture')[1]).not.toHaveProperty('url');
    const [pigna] = run.read('itemPictures', { item: 'una pigna parlante' }) as {
      use: { url: string | null; picture: { id: string | null } };
      pictures: {
        url: string | null;
        picture: { id: string | null; source: { message: string } };
      }[];
    }[];
    expect(pigna?.use).toMatchObject({ url: URL_B, picture: { id: mediaIdOf(jpeg(33)) } });
    expect(pigna?.pictures.map((p) => [p.picture.source.message, p.picture.id, p.url])).toEqual([
      [first, mediaIdOf(jpeg(31)), URL_A],
      [photo, mediaIdOf(jpeg(32)), null],
      [second, mediaIdOf(jpeg(33)), URL_B],
    ]);
    expect(told(run)).toEqual([]);
    await run.core.stop();
  });

  it('asks for a preview not built yet later, as a failed fetch; one built without a picture, untold', async () => {
    const d = path.join(dir, 'item-previews-pending');
    const run = await bootState(d, { photos: true });
    const box = await run.group('bob', '/usa@LoreGameBot scatolone');
    await run.group('LoreGameBot', BOX, { replyTo: box });
    const URL_A = 'https://example.net/pesce.jpg';
    // A message of its own, as the bot answers (#37).
    await run.group('bob', '/usa@LoreGameBot un pesce rosso');
    const answer = await run.group('LoreGameBot', '​Blub.', {
      media: { kind: 'preview', url: URL_A, photo: false, pending: true },
    });
    await run.fetched();
    expect(run.of('loregame.usePicture')).toMatchObject([
      { answer, media: 'preview', url: URL_A, pending: true },
    ]);
    const kinds = (r: typeof run, item: string) =>
      (
        r.read('itemPictures', { item }) as {
          pictures: { url: string | null; picture: { kind: string; id: string | null } }[];
        }[]
      )[0]?.pictures.map((p) => [p.picture.kind, p.url]);
    // Not asked for at once: Telegram has no picture yet.
    expect(kinds(run, 'un pesce rosso')).toEqual([['unknown', URL_A]]);
    // Built since: the first retry fetches it.
    run.account.givePhoto(GROUP, answer, { data: jpeg(34), mime: 'image/jpeg' });
    run.clock.advance(MIN);
    await run.fetched();
    expect(run.read('itemPictures', { item: 'un pesce rosso' })).toMatchObject([
      { use: { url: URL_A, picture: { id: mediaIdOf(jpeg(34)) } } },
    ]);
    // Another, still pending at a restart: the start asks for it, finds no picture: other, untold.
    await run.group('bob', '/usa@LoreGameBot pigna');
    const later = await run.group('LoreGameBot', '​Blub blub.', {
      media: { kind: 'preview', photo: false, pending: true },
    });
    await run.fetched();
    await run.core.stop();
    // The account finds no picture in it.
    expect(later).not.toBe(answer);
    const again = await bootState(d, { photos: true });
    await again.fetched();
    expect(
      again.printed.some((l) =>
        l.includes("the items' uses' pictures still wanted: 1 asked for at the start")
      )
    ).toBe(true);
    expect(kinds(again, 'una pigna parlante')).toEqual([['other', null]]);
    expect(told(again)).toEqual([]);
    await again.core.stop();
  });

  it('pairs a /usa’s standalone preview answer with the one /usa waiting in its chat (#37)', async () => {
    const run = await bootState(path.join(dir, 'item-previews-standalone'), { photos: true });
    // The box tells the catalogue the usable items, a reply to its /usa, which it ends.
    const box = await run.group('bob', '/usa@LoreGameBot scatolone');
    await run.group('LoreGameBot', BOX, { replyTo: box });
    const URL_A = 'https://example.net/pigna-a.jpg';
    const URL_B = 'https://example.net/pigna-b.jpg';
    const TEXT = '​La pigna ti guarda.';
    const preview = { kind: 'preview' as const, url: URL_A, photo: true };
    // Bob's /usa, then another player's turn and the bot's answer to it, then the use's answer,
    // a message of its own, in the same second.
    const command = await run.group('bob', '/usa@LoreGameBot pigna');
    const lore = await run.group('carol', '/lore');
    await run.group('LoreGameBot', 'Stai calmo maschio...', { replyTo: lore });
    await run.group('dave', 'ciao');
    const answer = await run.group('LoreGameBot', TEXT, {
      media: preview,
      photo: { data: jpeg(41), mime: 'image/jpeg' },
    });
    await run.fetched();
    expect(run.of('loregame.usePicture')).toEqual([
      expect.objectContaining({
        chat: GROUP,
        player: { username: 'bob' },
        owner: false,
        typed: 'pigna',
        command,
        answer,
        media: 'preview',
        url: URL_A,
      }),
    ]);
    expect(run.read('itemPictures', { item: 'una pigna parlante' })).toMatchObject([
      { use: { url: URL_A, picture: { id: mediaIdOf(jpeg(41)) } } },
    ]);
    // Edited, its preview another: its latest version, paired as it was.
    run.account.givePhoto(GROUP, answer, { data: jpeg(42), mime: 'image/jpeg' });
    run.clock.advance(5000);
    run.account.hearEdit({
      chat: GROUP,
      senderUsername: 'LoreGameBot',
      time: run.clock.now() - 5000,
      id: answer,
      text: TEXT,
      media: { ...preview, url: URL_B },
      edited: run.clock.now(),
    });
    await run.settle();
    await run.fetched();
    expect(run.of('loregame.usePicture')[1]).toMatchObject({
      command,
      answer,
      url: URL_B,
      edited: true,
    });
    // The owner's own /usa in the group, heard after its answer (#16): paired all the same.
    const mine = { chat: GROUP, senderUsername: 'alice', time: run.clock.now() };
    run.account.hear({
      ...mine,
      senderUsername: 'LoreGameBot',
      id: '90000001',
      text: TEXT,
      media: preview,
    });
    run.account.hear({
      ...mine,
      own: true,
      id: '90000000',
      text: '/usa@LoreGameBot un pesce rosso',
    });
    await run.settle();
    expect(run.of('loregame.usePicture')[2]).toMatchObject({
      chat: GROUP,
      owner: true,
      typed: 'un pesce rosso',
      command: '90000000',
      answer: '90000001',
    });
    // In private, the owner's, bare.
    await run.owner('/usa pigna');
    await run.bot(TEXT, { media: preview });
    expect(run.of('loregame.usePicture')[3]).toMatchObject({
      chat: '@LoreGameBot',
      owner: true,
      typed: 'pigna',
      media: 'preview',
    });
    // Two waiting in the group: the bot's answer tells not whose, so none's; none waiting, none's.
    run.clock.advance(MIN);
    await run.group('bob', '/usa pigna');
    await run.group('carol', '/usa@LoreGameBot un pesce rosso');
    await run.group('LoreGameBot', TEXT, { media: preview });
    await run.bot(TEXT, { media: preview });
    await run.fetched();
    expect(run.of('loregame.usePicture')).toHaveLength(4);
    // A burst of /usa answered by text, which ends no wait; then a script item's, answered by its
    // preview a few seconds later: the burst is past the window, so it is the only one waiting.
    run.clock.advance(MIN);
    for (const player of ['bob', 'carol', 'bob', 'carol', 'bob']) {
      await run.group(player, '/usa@LoreGameBot sasso');
      await run.group('LoreGameBot', 'Il sasso non fa niente.');
      run.clock.advance(15_000);
    }
    const script = await run.group('dave', '/usa pigna');
    run.clock.advance(3_000);
    const shown = await run.group('LoreGameBot', TEXT, { media: preview });
    expect(run.of('loregame.usePicture')[4]).toMatchObject({
      player: { username: 'dave' },
      typed: 'pigna',
      command: script,
      answer: shown,
    });
    await run.core.stop();
  });

  it('takes a /usa refused as ambiguous for the /usa’s, opening no flow: the next use pairs (#38)', async () => {
    const run = await bootState(path.join(dir, 'item-use-ambiguous'), { photos: true });
    const MANY =
      'Troppi oggetti trovati con quel nome (gemma)\n  - una gemma blu [B1]\n  - una gemma rossa [B2]';
    const TEXT = '​La gemma brilla.';
    const preview = { kind: 'preview' as const, url: 'https://example.net/gemma.jpg', photo: true };
    const sent = () => run.of('loregame.sent').map((e) => e['command']);
    // A recipe flow of the owner's, closed: a phantom would have reopened it.
    await run.owner('/generaricetta');
    await run.bot(
      'Seleziona ingredienti per la ricetta\nSelezionati: 0/7 (minimo 3)\n\nPagina 1/4'
    );
    await run.bot('Operazione annullata.');
    const flows = run.of('loregame.flow').length;
    // In private: the refusal replies to the /usa; 5 s later another /usa, its answer of its own.
    await run.bot(MANY, { replyTo: await run.owner('/usa gemma') });
    run.clock.advance(5000);
    const usa = await run.owner('/usa gemma rossa');
    run.clock.advance(283);
    await run.bot(TEXT, { media: preview });
    // A turn meanwhile: counted as sent.
    await run.owner('/lore');
    expect(run.of('loregame.usePicture')).toMatchObject([
      { chat: '@LoreGameBot', owner: true, typed: 'gemma rossa', command: usa, media: 'preview' },
    ]);
    expect(sent()).toContain('/lore');
    // In the group, the same.
    run.clock.advance(MIN);
    const refused = await run.group('alice', '/usa@LoreGameBot gemma', { own: true });
    await run.group('LoreGameBot', MANY, { replyTo: refused });
    run.clock.advance(5000);
    const used = await run.group('alice', '/usa@LoreGameBot gemma rossa', { own: true });
    const before = sent().length;
    await run.group('LoreGameBot', TEXT, { media: preview });
    await run.group('alice', '/lore@LoreGameBot', { own: true });
    expect(run.of('loregame.usePicture')[1]).toMatchObject({
      chat: GROUP,
      owner: true,
      typed: 'gemma rossa',
      command: used,
    });
    expect(sent().slice(before)).toEqual(['/lore']);
    // Another player's refused /usa opens no flow of theirs either.
    await run.group('LoreGameBot', MANY, { replyTo: await run.group('bob', '/usa gemma') });
    expect(run.of('loregame.flow')).toHaveLength(flows);
    expect(run.ready()['/lore']).not.toMatchObject({ why: FLOW_WHY });
    await run.core.stop();
  });

  it('keeps the picture its player gave at its creation, with what it holds', async () => {
    const run = await bootState(path.join(dir, 'item-creation'), { photos: true, ids: true });
    const DM = '@LoreGameBot';
    const command = await run.group('alice', '/generautilizzo', { own: true });
    await run.group('LoreGameBot', "Inserisci il nome dell'oggetto che vuoi rendere usabile.", {
      replyTo: command,
    });
    await run.group('alice', 'una pigna', { own: true });
    await run.group(
      'LoreGameBot',
      'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.',
      { replyTo: command }
    );
    // Its content, a photo sent in private: the flow is the player's, across chats.
    const content = String(T0 + 99);
    run.account.givePhoto(DM, content, { data: jpeg(6), mime: 'image/jpeg' });
    run.account.hear({
      chat: DM,
      senderUsername: 'alice',
      own: true,
      time: run.clock.now(),
      id: content,
      text: '',
      media: { kind: 'photo' },
    });
    await run.settle();
    await run.group(
      'LoreGameBot',
      "Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e l'immagine non potrà più essere modificata. Sei sicuro?",
      { replyTo: command }
    );
    await run.group('LoreGameBot', 'Oggetto reso usabile con successo!');
    await run.fetched();
    expect(run.of('loregame.generated')).toMatchObject([
      {
        kind: 'utility',
        name: 'una pigna',
        what: "l'immagine",
        content: { chat: DM, message: content, media: 'photo' },
      },
    ]);
    expect(run.read('creations', { kind: 'utility' })).toMatchObject([
      { name: 'una pigna', what: "l'immagine", content: { kind: 'photo', text: null } },
    ]);
    expect(pictures(run)).toMatchObject([
      {
        item: 'una pigna',
        use: null,
        creation: {
          player: { id: OWNER_ID },
          picture: { id: mediaIdOf(jpeg(6)), source: { via: 'utility', message: content } },
        },
      },
    ]);
    await run.core.stop();
  });

  it('backfills the past uses a rebuild gives, their photos asked for at the start, by message', async () => {
    const d = path.join(dir, 'item-backfill');
    const run = await bootState(d, { photos: true });
    await run.turn(lit('un sasso [B1]'));
    // A use heard live, naming no item: told live, so not again from the history.
    const live = await run.group('LoreGameBot', '', {
      replyTo: await run.group('bob', '/usa@LoreGameBot nulla'),
      media: { kind: 'photo' },
    });
    expect(run.of('core.notice').filter((n) => n['kind'] === 'told')).toHaveLength(1);
    await run.core.stop();
    // A history from the exports: the box that named the items, two uses with a photo, one a GIF,
    // and one naming two items.
    const at = (m: number) => T0 - 2 * 1440 * MIN + m * MIN;
    const use = (m: number, typed: string, answer: string, media = 'photo') => ({
      type: 'loregame.usePicture',
      t: at(m),
      chat: GROUP,
      player: { id: '2000' },
      owner: false,
      typed,
      command: String(Number(answer) - 1),
      answer,
      media,
    });
    const history = {
      format: 1,
      version: '0.71.0',
      made: '2026-11-06T00:00:00.000Z',
      since: null,
      chats: { [GROUP]: { from: at(0), until: at(10) } },
      events: [
        {
          type: 'loregame.used',
          t: at(0),
          chat: GROUP,
          player: { id: '2000' },
          owner: false,
          item: 'uno scatolone da trasloco 📦',
          found: [
            { item: 'una pigna parlante', rarity: 'B3', tags: ['usabile'], level: null },
            { item: 'un pesce rosso', rarity: 'B1', tags: ['usabile'], level: null },
            { item: 'un pesce rosso grande', rarity: 'B2', tags: ['usabile'], level: null },
          ],
        },
        use(1, 'pigna', '501'),
        use(2, 'un pesce rosso', '503'),
        use(3, 'pesce rosso grande', '505', 'animation'),
        use(4, 'pesce', '507'),
        use(5, 'sasso', '509'),
        { ...use(6, 'nulla', live), t: T0 + 31 * MIN },
      ],
    };
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify(history));
    const given = [
      { chat: GROUP, message: '501', photo: { data: jpeg(11), mime: 'image/jpeg' } },
      { chat: GROUP, message: '503', photo: 'not connected' },
    ];
    const again = await bootState(d, { photos: true, given });
    await again.fetched();
    const pics = again.read('itemPictures') as {
      item: string;
      pictures: { picture: { id: string | null; kind: string } }[];
    }[];
    expect(pics.map((x) => [x.item, x.pictures.map((p) => p.picture.kind)])).toEqual([
      ['un pesce rosso', ['unknown']],
      ['un pesce rosso grande', ['other']],
      ['una pigna parlante', ['image']],
    ]);
    expect(pics[2]?.pictures[0]?.picture.id).toBe(mediaIdOf(jpeg(11)));
    expect(
      again.printed.some((l) =>
        l.includes("the items' uses' pictures still wanted: 2 asked for at the start")
      )
    ).toBe(true);
    // Each past use told once, as a live one: the GIF, the use naming two, the one naming none.
    const told = again
      .of('core.notice')
      .filter((n) => n['kind'] === 'told' && n['node'] === 'loregame-state');
    expect(told.map((n) => n['text'])).toEqual([
      unfetchableText('un pesce rosso grande', 'use', 'animation'),
      unmatchedText('pesce', ['un pesce rosso', 'un pesce rosso grande']),
      unmatchedText('sasso', []),
    ]);
    // The failed one tried again, bounded, as any other.
    again.account.givePhoto(GROUP, '503', { data: jpeg(12), mime: 'image/jpeg' });
    again.clock.advance(MIN);
    await again.fetched();
    expect(again.read('itemPictures', { item: 'un pesce rosso' })).toMatchObject([
      { use: { player: { id: '2000' }, picture: { id: mediaIdOf(jpeg(12)) } } },
    ]);
    await again.core.stop();
    // Rebuilt again from the same history: none told again.
    fs.writeFileSync(path.join(docs, 'history.json'), JSON.stringify(history));
    const third = await bootState(d, { photos: true, given });
    await third.fetched();
    expect(third.of('core.notice').filter((n) => n['kind'] === 'told')).toEqual([]);
    await third.core.stop();
  });

  it('adds the section, empty, to a state kept before 0.70.0', async () => {
    const d = path.join(dir, 'item-migration');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    delete kept.state.item_pictures;
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 9 }));
    const migrated = await bootState(d);
    expect(migrated.read('itemPictures')).toEqual([]);
    await migrated.core.stop();
  });
});

describe('a bot account the game names', () => {
  const QUESTBOT = { senderId: '5000', senderBot: true };
  type Run = Awaited<ReturnType<typeof bootState>>;
  const players = (run: Run) => Object.keys(run.read('get', { path: 'players' }) as object);
  /** The owner gives @QuestBot a stone, in the group. */
  const give = async (run: Run): Promise<void> => {
    await run.group('alice', '/dai questbot sasso', { own: true, senderId: OWNER_ID });
    await run.group('LoreGameBot', 'Hai inviato 1x un sasso [B1] a questbot!');
  };

  it('makes no player of one the people directory knows, learned live as a fact of its log', async () => {
    const d = path.join(dir, 'bot-live');
    const run = await bootState(d, { group: true, keptPeople: true });
    await run.group('QuestBot', 'ciao', QUESTBOT);
    await give(run);
    expect(run.of('loregame.gift').at(-1)).toMatchObject({ to: { id: '5000' } });
    expect(players(run)).toEqual([]);
    expect(run.of('loregame-state.bot')).toMatchObject([{ id: '5000', usernames: ['QuestBot'] }]);
    expect(run.read('get', { path: 'bots' })).toEqual({
      '5000': { usernames: ['QuestBot'], since: new Date(T0).toISOString() },
    });
    // Known: a second gift records nothing more.
    await give(run);
    expect(run.of('loregame-state.bot')).toHaveLength(1);
    // A forwarded confirmation is still taken: its origin is the game's bot.
    const at = '2026-11-01T09:30:00.000Z';
    expect(run.act('catalogueForwarded', { item: 'la lanterna', rarity: 'X', at })).toEqual({
      ok: true,
      added: true,
    });
    await run.core.stop();
  });

  it('sweeps one first seen after its records were kept at the next start; a rebuild keeps it', async () => {
    const d = path.join(dir, 'bot-later');
    const run = await bootState(d, { group: true, keptPeople: true });
    await give(run);
    expect(players(run)).toEqual(['questbot']);
    // Seen since: no event names it, so it is a player until the next start.
    await run.group('QuestBot', 'ciao', QUESTBOT);
    expect(players(run)).toEqual(['questbot']);
    await run.core.stop();
    const again = await bootState(d, { group: true, keptPeople: true });
    expect(players(again)).toEqual([]);
    expect(again.read('get', { path: 'bots.5000.usernames' })).toEqual(['questbot']);
    await again.core.stop();
    // Rebuilt from the whole log, the directory forgotten: the fact in the log sweeps it again.
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    fs.rmSync(path.join(docs, 'state.json'));
    fs.rmSync(path.join(d, 'people.json'));
    const rebuilt = await bootState(d, { group: true, keptPeople: true });
    expect(players(rebuilt)).toEqual([]);
    expect(rebuilt.of('loregame-state.bot')).toHaveLength(0);
    await rebuilt.core.stop();
  });

  it('fetches no profile picture of one', async () => {
    const d = path.join(dir, 'bot-profile');
    const run = await bootState(d, { photos: true, ids: true });
    await run.group('QuestBot', 'ciao', QUESTBOT);
    const asked = await run.group('alice', '/info questbot', { own: true, senderId: OWNER_ID });
    await run.group('LoreGameBot', PROFILE_OF('QuestBot'), {
      replyTo: asked,
      photo: { data: jpeg(31), mime: 'image/jpeg' },
    });
    await run.fetched();
    expect(run.of('loregame.profile').at(-1)).toMatchObject({ player: { id: '5000' } });
    expect(players(run)).toEqual([]);
    expect(run.read('media', { id: mediaIdOf(jpeg(31)) })).toEqual({ ok: true, media: null });
    await run.core.stop();
  });

  it('adds the section, none known, to a state kept before 0.82.0', async () => {
    const d = path.join(dir, 'bot-migration');
    const run = await bootState(d);
    await run.turn(lit('un sasso [B1]'));
    await run.core.stop();
    const docs = path.join(d, 'data', 'instances', 'loregame-state');
    const kept = JSON.parse(fs.readFileSync(path.join(docs, 'state.json'), 'utf8'));
    delete kept.state.bots;
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const meta = JSON.parse(fs.readFileSync(path.join(docs, '_meta.json'), 'utf8'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: meta.version - 6 }));
    const migrated = await bootState(d);
    expect(migrated.read('get', { path: 'bots' })).toEqual({});
    expect(migrated.read('held')).toEqual({ 'un sasso': 1 });
    await migrated.core.stop();
  });
});
