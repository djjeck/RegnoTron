/** The item names that look alike, on the running node: asked, answered, rebuilt, migrated. */
import { type BusEvent } from '@megabottron1999/core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ItemPairView } from '#src/item-names.ts';
import { bootState, GROUP, MIN, T0 } from '#test/state-run.ts';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'item-names-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

type Run = Awaited<ReturnType<typeof bootState>>;
const BOT = 'LoreGameBot';
const DAY = 24 * 60 * MIN;
const OLD = 'la torta di @alice';
const NEW = 'la torta di alice';
const iso = (t: number): string => new Date(t).toISOString();

const gain = (item: string): string =>
  `Lore - Il Bosco Inventato ⛅️ [B1]\n\nUna storia.\nHai ottenuto ${item}!`;
/** A player's turn in the group, that drops an item. */
const drops = async (run: Run, who: string, item: string): Promise<void> => {
  const turn = await run.group(who, '/lore');
  await run.group(BOT, gain(`${item} [B1]`), { replyTo: turn });
};
/** What the owner was told, whole. */
const told = (run: Run): string[] =>
  run
    .all()
    .filter((e) => /notif|notice/u.test(e.type))
    .map((e) => JSON.stringify(e))
    .filter((t) => t.includes('look alike'));
const pairs = (run: Run, status?: string): ItemPairView[] =>
  run.read('itemNames', status === undefined ? {} : { status }) as ItemPairView[];
const docs = (d: string): string => path.join(d, 'data', 'instances', 'loregame-state');
const json = (d: string, f: string) =>
  JSON.parse(fs.readFileSync(path.join(docs(d), f), 'utf8')) as Record<string, unknown>;
const write = (d: string, f: string, v: unknown): void =>
  fs.writeFileSync(path.join(docs(d), f), JSON.stringify(v));
const kept = (e: BusEvent[]) =>
  e.map(({ type, old, new: name, status }) => [type, old, name, status]);

describe('two item names that look alike, on the running node', () => {
  it('are told the owner once, read under one name once they answer, and kept by a rebuild', async () => {
    const run = await bootState(dir, { group: true });
    await drops(run, 'bob', OLD);
    run.clock.advance(DAY);
    await drops(run, 'carol', NEW);
    expect(told(run)).toHaveLength(1);
    expect(told(run)[0]).toContain(OLD);
    expect(run.of('loregame-state.itemNamesRaised')).toMatchObject([
      { old: OLD, new: NEW, rarity: 'B1', status: 'open' },
    ]);
    expect(run.of('loregame-state.discovery').map((e) => [e['name'], e['maybe']])).toEqual([
      [OLD, undefined],
      [NEW, [OLD]],
    ]);
    // Another drop of the new name: nothing more to tell.
    run.clock.advance(MIN);
    await drops(run, 'dave', NEW);
    expect(told(run)).toHaveLength(1);
    expect(pairs(run, 'open')).toMatchObject([
      { seen: { old: { last: iso(T0) }, new: { last: iso(T0 + DAY + MIN) } } },
    ]);

    // Refused, with why, and nothing written.
    for (const [input, error] of [
      [{ old: OLD, new: 'un orso', answer: 'same' }, 'no catalogued item'],
      [{ old: NEW, new: OLD, answer: 'same' }, 'is the older name'],
      [{ old: OLD, new: NEW, answer: 'forse' }, ''],
    ] as const)
      expect(run.act('answerItemNames', input)).toEqual({
        ok: false,
        error: expect.stringContaining(error),
      });
    expect(run.of('loregame-state.names')).toEqual([]);

    const before = Object.fromEntries(
      ['catalogue', 'discoveries', 'creations', 'recipes', 'places'].map((q) => [q, run.read(q)])
    );
    const yes = { old: OLD, new: NEW, answer: 'same' };
    expect(run.act('answerItemNames', yes)).toMatchObject({
      ok: true,
      pair: { status: 'same', by: 'owner' },
    });
    // The same again: theirs already, nothing written.
    expect(run.act('answerItemNames', yes)).toMatchObject({ ok: true });
    await run.settle();
    expect(run.of('loregame-state.names')).toHaveLength(1);
    expect(run.of('loregame-state.itemNamesAnswered')).toMatchObject([
      { old: OLD, new: NEW, status: 'same', before: 'open' },
    ]);
    // Nothing else is news of it.
    expect(run.of('loregame-state.discovery')).toHaveLength(2);
    expect(run.of('loregame-state.itemsCatalogued')).toHaveLength(2);
    // Every query answers under the new name, asked by either.
    const joined = (r: Run): void => {
      expect(Object.keys(r.read('catalogue') as object)).toEqual([NEW]);
      for (const name of [OLD, NEW]) {
        expect(r.read('discovery', { kind: 'item', name })).toMatchObject({
          name: NEW,
          at: iso(T0),
        });
        expect(r.read('holders', { item: name })).toHaveLength(3);
        expect(r.read('itemName', { name })).toBe(NEW);
      }
      expect(r.read('itemName', { name: OLD, at: iso(T0 + 9 * DAY) })).toBe(OLD);
      expect(r.read('itemLinks')).toEqual([
        { old: OLD, new: NEW, since: iso(T0 + DAY), joined: false },
      ]);
    };
    joined(run);
    // As kept: each under the name it was seen with.
    expect(Object.keys(run.read('get', { path: 'catalogue' }) as object)).toEqual([OLD, NEW]);
    // The next drop is no news.
    await drops(run, 'erin', NEW);
    expect(run.of('loregame-state.discovery')).toHaveLength(2);
    run.act('answerItemNames', { ...yes, answer: 'open' });
    // Undone: as before, but for the drop since; and not asked again, whatever is told.
    expect(run.read('catalogue')).toEqual(before['catalogue']);
    expect(run.read('discoveries')).toEqual(before['discoveries']);
    await drops(run, 'erin', NEW);
    expect(told(run)).toHaveLength(1);
    run.act('answerItemNames', yes);
    await run.settle();
    await run.core.stop();
    expect(run.act('answerItemNames', yes)).toEqual({ ok: false, error: 'not running' });

    // Rebuilt from the log: the answers read back, at their place in it; nothing told.
    const since = '2026-10-01T00:00:00.000Z';
    write(dir, 'history.json', {
      format: 1,
      version: '0.87.0',
      made: since,
      since,
      chats: {},
      events: [],
    });
    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    await again.settle();
    expect(pairs(again)).toMatchObject([{ status: 'same', by: 'owner' }]);
    expect(again.read('holders', { item: OLD })).toHaveLength(4);
    expect(again.read('itemName', { name: OLD })).toBe(NEW);
    expect(told(again)).toEqual([]);
    expect(kept(again.all()).filter(([type]) => String(type).includes('itemNames'))).toEqual([]);
    await again.core.stop();
  });

  it('are told apart by the bot, with the message that did; an edit of an older one does not', async () => {
    const run = await bootState(dir, { group: true });
    const listing = (item: string) => `carol, hai:\n> ${item} [B1] x2`;
    const asked = await run.group('carol', '/zaino');
    const said = run.clock.now();
    const page = await run.group(BOT, listing(OLD), {
      replyTo: asked,
      buttons: [['🔒', '▶️']],
    });
    run.clock.advance(DAY);
    await drops(run, 'bob', NEW);
    // The listing of the day before, its page turned: it says when it was first sent.
    await run.edit(page, listing(OLD), {
      replyTo: asked,
      time: said,
      buttons: [['◀️', '🔒']],
    });
    expect(run.of('loregame.inventory').at(-1)).toMatchObject({ edited: true, sent: said });
    expect(pairs(run)).toMatchObject([{ status: 'open', evidence: null }]);
    run.clock.advance(MIN);
    await drops(run, 'dave', OLD);
    const answer = run.of('loregame.playerTurn').at(-1)?.['answer'];
    expect(pairs(run)).toMatchObject([
      {
        status: 'different',
        by: 'evidence',
        evidence: { rule: 'after', event: 'loregame.playerTurn', chat: GROUP, message: answer },
      },
    ]);
    expect(run.of('loregame-state.itemNamesSettled')).toHaveLength(1);
    await run.core.stop();
  });

  it('are asked about, and freed, by a creation forwarded', async () => {
    const run = await bootState(dir, { group: true });
    await drops(run, 'carol', NEW);
    // The item's creation, from before its name was changed.
    const old = { item: OLD, rarity: 'B1', at: iso(T0 - DAY) };
    expect(run.act('catalogueForwarded', old)).toEqual({ ok: true, added: true });
    await run.settle();
    expect(pairs(run)).toMatchObject([{ old: OLD, new: NEW, status: 'open' }]);
    expect(told(run)).toHaveLength(1);
    run.act('answerItemNames', { old: OLD, new: NEW, answer: 'same' });
    run.clock.advance(DAY);
    // Another made since under the old name: a new item.
    const anew = { ...old, at: iso(T0 + DAY / 2) };
    expect(run.act('catalogueForwarded', anew)).toEqual({ ok: true, added: true });
    expect(run.act('catalogueForwarded', anew)).toEqual({ ok: true, added: false });
    await run.settle();
    expect(run.read('catalogue')).toMatchObject({
      [NEW]: { first: iso(T0 - DAY), seen: iso(T0) },
      [OLD]: { first: anew.at, seen: null },
    });
    expect(run.read('itemName', { name: OLD })).toBe(OLD);
    expect(run.read('itemName', { name: OLD, at: old.at })).toBe(NEW);
    expect(run.act('answerItemNames', { old: OLD, new: NEW, answer: 'open' })).toEqual({
      ok: false,
      error: expect.stringContaining('for good'),
    });
    await run.core.stop();
  });

  it('are raised by the migration to 0.87.0, told in one notice, with what the log says', async () => {
    const run = await bootState(dir, { group: true });
    await drops(run, 'bob', OLD);
    await drops(run, 'bob', 'un vaso');
    await drops(run, 'bob', 'una lampada');
    run.clock.advance(DAY);
    for (const item of [NEW, 'Un vaso', 'Una lampada']) await drops(run, 'carol', item);
    run.clock.advance(MIN);
    await drops(run, 'dave', 'una lampada');
    const at = iso(run.clock.now());
    await run.settle();
    await run.core.stop();
    // As 0.86.1 kept it: no names asked about, no one told.
    const state = json(dir, 'state.json') as { state: Record<string, unknown> };
    const { names: _, last_seen: __, ...rest } = state.state;
    write(dir, 'state.json', { ...state, state: rest });
    write(dir, 'state-before-history.json', { ...state, state: rest });
    fs.rmSync(path.join(docs(dir), 'names-told.json'));
    write(dir, '_meta.json', { version: (json(dir, '_meta.json')['version'] as number) - 1 });

    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    await again.settle();
    expect(pairs(again).map((p) => [p.old, p.new, p.status])).toEqual([
      [OLD, NEW, 'open'],
      ['un vaso', 'Un vaso', 'open'],
      ['una lampada', 'Una lampada', 'different'],
    ]);
    expect(pairs(again)[2]).toMatchObject({
      evidence: { rule: 'after', chat: GROUP, at },
      seen: { old: { last: at } },
    });
    expect(told(again)).toHaveLength(1);
    expect(told(again)[0]).toContain('2 pairs');
    // No news, and nothing linked.
    expect(again.of('loregame-state.discovery')).toEqual([]);
    expect(again.of('loregame-state.itemNamesSettled')).toEqual([]);
    expect(again.read('itemLinks')).toEqual([]);
    expect(fs.existsSync(path.join(docs(dir), 'names-backfill.json'))).toBe(false);
    const before = json(dir, 'state-before-history.json') as {
      state: { names: { pairs: unknown[] } };
    };
    expect(before.state.names.pairs).toHaveLength(3);
    await again.core.stop();
    // Told once: not at the next start.
    const third = await bootState(dir, { group: true, at: T0 + 3 * DAY });
    await third.settle();
    expect(told(third)).toEqual([]);
    await third.core.stop();
  });

  it('are raised at a start that finds more, the store at the same version, those kept unchanged', async () => {
    const run = await bootState(dir, { group: true });
    const broken = ['una torta\ndi mele', 'una tortadi mele'];
    for (const item of [OLD, broken[0] as string]) await drops(run, 'bob', item);
    run.clock.advance(DAY);
    for (const item of [NEW, broken[1] as string]) await drops(run, 'carol', item);
    run.act('answerItemNames', { old: OLD, new: NEW, answer: 'same' });
    await run.settle();
    await run.core.stop();
    // As a comparison that did not find the second pair kept it.
    const state = json(dir, 'state.json') as { state: { names: { pairs: ItemPairView[] } } };
    const { pairs: all } = state.state.names;
    expect(all).toHaveLength(2);
    state.state.names.pairs = all.slice(0, 1);
    write(dir, 'state.json', state);
    write(dir, 'names-told.json', [JSON.stringify([OLD, NEW])]);
    const { version } = json(dir, '_meta.json');

    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    await again.settle();
    expect(pairs(again)).toMatchObject([
      { old: OLD, new: NEW, status: 'same', by: 'owner' },
      { old: broken[0], new: broken[1], status: 'open', evidence: null },
    ]);
    expect((again.read('get', { path: 'names' }) as { pairs: unknown[] }).pairs[0]).toEqual(all[0]);
    expect(told(again)).toHaveLength(1);
    expect(told(again)[0]).not.toContain(NEW);
    expect(again.of('loregame-state.itemNamesRaised')).toEqual([]);
    await again.core.stop();
    // No migration: the version before may be put back.
    expect(json(dir, '_meta.json')['version']).toBe(version);
    const third = await bootState(dir, { group: true, at: T0 + 3 * DAY });
    await third.settle();
    expect(told(third)).toEqual([]);
    expect(pairs(third)).toHaveLength(2);
    expect(third.printed.filter((l) => l.includes('never asked about'))).toEqual([]);
    await third.core.stop();
  });

  it('are told at the start after the migration, the log telling nothing of them', async () => {
    const run = await bootState(dir, { group: true });
    await drops(run, 'bob', OLD);
    run.clock.advance(DAY);
    await drops(run, 'carol', NEW);
    await run.settle();
    await run.core.stop();
    const state = json(dir, 'state.json') as {
      state: Record<string, unknown>;
      freshness: Record<string, unknown>;
    };
    const { names: _, last_seen: __, ...rest } = state.state;
    const { names: ___, last_seen: ____, ...freshness } = state.freshness;
    write(dir, 'state.json', { ...state, state: rest, freshness });
    fs.rmSync(path.join(docs(dir), 'names-told.json'));
    write(dir, '_meta.json', { version: (json(dir, '_meta.json')['version'] as number) - 1 });
    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    await again.settle();
    expect(pairs(again, 'open')).toHaveLength(1);
    expect(told(again)).toHaveLength(1);
    await again.core.stop();
  });
});
