/** The complete looks at the ingredient menu, on the running node: told, answered, kept, rebuilt. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type MissingItem } from '#src/looks.ts';
import { bootState, MIN, T0 } from '#test/state-run.ts';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

type Run = Awaited<ReturnType<typeof bootState>>;
const BOT = 'LoreGameBot';
const DAY = 24 * 60 * MIN;
const iso = (t: number): string => new Date(t).toISOString();
const drops = async (run: Run, who: string, item: string): Promise<void> => {
  const turn = await run.group(who, '/lore');
  const text = `Lore - Il Bosco Inventato ⛅️ [B1]\n\nUna storia.\nHai ottenuto ${item}!`;
  await run.group(BOT, text, { replyTo: turn });
};
const menu = (n: number, of: number, o: { filter?: string; selected?: string } = {}): string =>
  [
    'Seleziona ingredienti per la ricetta',
    `Filtro attivo: ${o.filter ?? 'Nessuno'}`,
    `Selezionati: ${o.selected === undefined ? 0 : 1}/7 (minimo 3)`,
    ...(o.selected === undefined
      ? []
      : ['', 'Ingredienti selezionati (per tier):', `▫️ ${o.selected}`]),
    '',
    `Pagina ${n}/${of}`,
  ].join('\n');
const buttons = (...items: string[]): string[][] => [
  ...items.map((i) => [`▫️ ${i}`]),
  ['◀️', '▶️'],
  ['Filtra livello 🔍'],
];
/** What the owner was told of the looks, whole. */
const told = (run: Run): string[] =>
  run
    .all()
    .filter((e) => /notif|notice/u.test(e.type))
    .map((e) => JSON.stringify(e))
    .filter((t) => t.includes('ingredient menu'));
const missing = (run: Run, input: object = {}): MissingItem[] =>
  run.read('missingItems', { ...input }) as MissingItem[];
const names = (all: MissingItem[]): string[] => all.map((m) => m.item);
const docs = (d: string): string => path.join(d, 'data', 'instances', 'loregame-state');

/** An instance that knows four items, a day before its menus. */
async function boot(): Promise<Run> {
  const run = await bootState(dir, { group: true });
  for (const item of ['un vaso', 'un sasso', 'una lampada', 'una candela'])
    await drops(run, 'bob', `${item} [B1]`);
  run.clock.advance(DAY);
  return run;
}

describe('a complete look at the ingredient menu, on the running node', () => {
  it('asks the owner once, over a restart midway, and takes their answer', async () => {
    const run = await boot();
    const time = run.clock.now();
    const id = await run.group(BOT, menu(1, 3), { buttons: buttons('un vaso [B1]') });
    await run.edit(id, menu(3, 3), { time, buttons: buttons('un fiore [B1]') });
    await run.settle();
    await run.core.stop();

    const again = await bootState(dir, { group: true, at: time + MIN });
    expect(missing(again)).toEqual([]);
    await again.edit(id, menu(2, 3), {
      time,
      buttons: buttons('un sasso [B1]', 'una lunga scala che ...'),
    });
    expect(names(missing(again))).toEqual(['una lampada', 'una candela']);
    expect(missing(again)[0]).toMatchObject({
      first: { sent: iso(time), at: iso(time + MIN), message: id },
      seen: { last: iso(T0) },
      candidates: [{ item: 'un fiore' }],
    });
    expect(again.read('menuLooks')).toMatchObject({
      coverage: [{ rarity: 'B1', listed: 3 }],
      unknown: [{ label: 'una lunga scala che ' }],
    });
    expect(told(again)).toHaveLength(1);
    expect(told(again)[0]).toContain('una candela');
    expect(again.of('loregame-state.menuLookFound')).toHaveLength(1);

    // Another look finds nothing new: nothing told.
    const look = async (run: Run, items: string[], o: object = {}): Promise<void> => {
      await run.group(BOT, menu(1, 1), {
        buttons: buttons(...items.map((i) => `${i} [B1]`)),
        ...o,
      });
    };
    again.clock.advance(MIN);
    await look(again, ['un vaso', 'un sasso', 'un fiore']);
    expect(told(again)).toHaveLength(1);

    for (const [input, error] of [
      [{ item: 'un orso', answer: 'removed' }, 'no catalogued item'],
      [{ item: 'un vaso', answer: 'removed' }, 'no complete look'],
      [{ item: 'una lampada', answer: 'forse' }, ''],
    ] as const)
      expect(again.act('answerMissingItem', input)).toEqual({
        ok: false,
        error: expect.stringContaining(error) as string,
      });
    const gone = { item: 'una lampada', answer: 'removed' };
    again.clock.advance(MIN);
    const at = iso(again.clock.now());
    expect(again.act('answerMissingItem', gone)).toMatchObject({
      ok: true,
      item: { status: 'removed', at },
    });
    // The same again: nothing written.
    expect(again.act('answerMissingItem', gone)).toMatchObject({ ok: true });
    // The other was renamed: missing no more.
    const same = { old: 'una candela', new: 'un fiore', answer: 'same' };
    expect(again.act('answerItemNames', same)).toMatchObject({ ok: true });
    await again.settle();
    expect(again.of('loregame-state.missing')).toHaveLength(1);
    expect(again.of('loregame-state.missingItemAnswered')).toMatchObject([
      { item: 'una lampada', status: 'removed', before: 'open' },
    ]);
    const answered = (r: Run): void => {
      expect(missing(r)).toMatchObject([{ item: 'una lampada', status: 'removed', at }]);
      const all = r.read('catalogue') as Record<string, object>;
      expect(all['una lampada']).toMatchObject({ rarity: 'B1', removed: at });
      expect(Object.values(all).filter((x) => 'removed' in x)).toHaveLength(1);
      expect(r.read('holders', { item: 'una lampada' })).toHaveLength(1);
    };
    answered(again);
    await again.core.stop();
    expect(again.act('answerMissingItem', gone)).toEqual({ ok: false, error: 'not running' });

    // Rebuilt from the log: the answers read back; nothing told.
    const since = '2026-10-01T00:00:00.000Z';
    fs.writeFileSync(
      path.join(docs(dir), 'history.json'),
      JSON.stringify({ format: 1, version: '0.87.4', made: since, since, chats: {}, events: [] })
    );
    const rebuilt = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    await rebuilt.settle();
    answered(rebuilt);
    expect(told(rebuilt)).toEqual([]);
    // Dropped again: in the game after all.
    await drops(rebuilt, 'carol', 'una lampada [B1]');
    expect(missing(rebuilt)).toEqual([]);
    expect(rebuilt.of('loregame-state.missingItemFound')).toMatchObject([
      { item: 'una lampada', status: 'removed', found: 'named' },
    ]);
    await rebuilt.core.stop();
  });

  it('takes several answers as one fact and one change, kept by a rebuild', async () => {
    const run = await boot();
    await run.group(BOT, menu(1, 1), { buttons: buttons('un vaso [B1]') });
    await run.settle();
    const changes = run.of('loregame-state.changed').length;
    const answers = [
      { item: 'un sasso', answer: 'removed' },
      { item: 'una lampada', answer: 'removed' },
      { item: 'un vaso', answer: 'removed' },
    ];
    const taken = {
      ok: true,
      answered: ['un sasso', 'una lampada'],
      refused: [{ item: 'un vaso', error: expect.stringContaining('no complete look') as string }],
    };
    expect(run.act('answerMissingItems', { answers })).toEqual(taken);
    await run.settle();
    // Given again: nothing written, nothing told.
    expect(run.act('answerMissingItems', { answers })).toEqual(taken);
    expect(run.act('answerMissingItems', { answers: [] })).toMatchObject({ ok: false });
    await run.settle();
    expect(run.of('loregame-state.changed')).toHaveLength(changes + 1);
    expect(run.of('loregame-state.missing')).toMatchObject([{ answers: [{}, {}] }]);
    expect(run.of('loregame-state.missingItemAnswered')).toEqual([]);
    expect(run.of('loregame-state.missingItemsAnswered')).toMatchObject([
      { items: [{ item: 'un sasso', before: 'open' }, { item: 'una lampada' }] },
    ]);
    await run.core.stop();
    expect(run.act('answerMissingItems', { answers })).toEqual({ ok: false, error: 'not running' });
    const since = '2026-10-01T00:00:00.000Z';
    fs.writeFileSync(
      path.join(docs(dir), 'history.json'),
      JSON.stringify({ format: 1, version: '0.87.7', made: since, since, chats: {}, events: [] })
    );
    const rebuilt = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    expect(names(missing(rebuilt, { status: 'removed' }))).toEqual(['un sasso', 'una lampada']);
    await rebuilt.core.stop();
  });

  it('reads what a look kept by 0.87.6 listed in the log, once', async () => {
    const run = await boot();
    await drops(run, 'bob', 'Un vaso [B1]');
    const time = run.clock.now();
    const id = await run.group(BOT, menu(1, 2), { buttons: buttons('Un vaso [B1]') });
    await run.edit(id, menu(2, 2), { time, buttons: buttons('un sasso [B1]') });
    await run.settle();
    const pairs = (r: Run) => r.read('itemNames', {}) as { says?: { what: string } }[];
    const before = pairs(run);
    expect(before).toMatchObject([{ menu: { old: { is: 'missing' }, new: { is: 'listed' } } }]);
    await run.core.stop();
    /** The state as 0.87.6 kept it: how many were listed alone. */
    const older = (): void => {
      const file = path.join(docs(dir), 'state.json');
      const kept = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        state: { looks: { coverage: Record<string, object> } };
      };
      for (const c of Object.values(kept.state.looks.coverage)) {
        Reflect.deleteProperty(c, 'names');
        Reflect.deleteProperty(c, 'cut');
      }
      fs.writeFileSync(file, JSON.stringify(kept));
    };
    older();
    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    expect(pairs(again)).toEqual(before);
    expect(told(again)).toEqual([]);
    expect(fs.existsSync(path.join(docs(dir), 'menus-read.json'))).toBe(true);
    await again.core.stop();
    // Read once: a log that did not tell is not read at every start.
    older();
    const third = await bootState(dir, { group: true, at: T0 + 3 * DAY });
    expect(pairs(third)).toMatchObject([{ says: { what: 'unknown' } }]);
    await third.core.stop();
  });

  it('tells nothing of history, and the next live look does', async () => {
    const run = await boot();
    await run.bot(menu(1, 1), { buttons: buttons('un vaso [B1]'), playback: true });
    expect(names(missing(run))).toEqual(['un sasso', 'una lampada', 'una candela']);
    expect(told(run)).toEqual([]);
    expect(run.of('loregame-state.menuLookFound')).toEqual([]);
    run.clock.advance(MIN);
    await run.bot(menu(1, 1), { buttons: buttons('un vaso [B1]') });
    expect(told(run)).toHaveLength(1);
    // That one exists: asked again once a later look misses it.
    run.clock.advance(MIN);
    run.act('answerMissingItem', { item: 'un sasso', answer: 'exists' });
    expect(names(missing(run))).toEqual(['una lampada', 'una candela']);
    expect(missing(run, { item: 'un sasso' })).toMatchObject([{ status: 'exists' }]);
    run.clock.advance(MIN);
    await run.bot(menu(1, 1), { buttons: buttons('un vaso [B1]') });
    expect(told(run)).toHaveLength(2);
    expect(told(run)[1]).toContain('un sasso');
    expect(told(run)[1]).not.toContain('una lampada');
    await run.core.stop();
  });

  it('has each page told once, whatever is pressed, and every item of a filter’s page', async () => {
    const run = await boot();
    const time = run.clock.now();
    const at = { time };
    const [one, two] = [buttons('un vaso [B1]'), buttons('un sasso [B1]')];
    const id = await run.group(BOT, menu(1, 2), { buttons: one });
    await run.edit(id, menu(2, 2), { ...at, buttons: two });
    await run.edit(id, menu(1, 2), { ...at, buttons: one });
    await run.edit(id, menu(1, 2, { selected: 'un vaso [B1]' }), { ...at, buttons: one });
    const events = () => run.of('loregame.ingredients');
    expect(events()).toMatchObject([
      { page: { number: 1, of: 2, filter: 'Nessuno', selected: 0, cut: [] } },
      { edited: true, sent: time, page: { number: 2 } },
    ]);
    const filter = 'Il Bosco Inventato ⛅️ [B1]';
    await run.edit(id, menu(1, 1, { filter }), { ...at, buttons: [...one, ...two] });
    expect(events()).toHaveLength(3);
    expect(events()[2]).toMatchObject({
      items: [{ item: 'un vaso' }, { item: 'un sasso' }],
      page: { filter },
    });
    expect(run.read('menuLooks')).toMatchObject({
      coverage: [{ rarity: 'B1', look: { rarity: 'B1' }, listed: 2 }],
    });
    await run.core.stop();
  });

  it('is complete at once for a menu of one page, which says none', async () => {
    const run = await boot();
    const filter = 'Il Bosco Inventato ⛅️ [B1]';
    const text = (o: { selected?: string } = {}): string =>
      menu(1, 1, { filter, ...o }).replace('\n\nPagina 1/1', '');
    const time = run.clock.now();
    const rest = [['Filtra livello 🔍', 'Resetta filtri 🔄'], ['Annulla ❌']];
    const item = ['▫️ un vaso [B1]'];
    // Empty, turned by a button, something selected: no look.
    const id = await run.group(BOT, text(), { buttons: rest });
    await run.edit(id, text(), { time, buttons: [item, ['🔒', '▶️'], ...rest] });
    await run.edit(id, text({ selected: 'un vaso [B1]' }), { time, buttons: [item, ...rest] });
    expect(run.read('menuLooks')).toEqual({ coverage: [], unknown: [] });
    await run.edit(id, text(), { time, buttons: [item, ...rest] });
    expect(run.read('menuLooks')).toMatchObject({ coverage: [{ rarity: 'B1', listed: 1 }] });
    expect(names(missing(run))).toEqual(['un sasso', 'una lampada', 'una candela']);
    expect(told(run)).toHaveLength(1);
    await run.core.stop();
  });

  it('needs no migration: a state without it is one before any look', async () => {
    const run = await boot();
    await run.settle();
    await run.core.stop();
    const state = JSON.parse(fs.readFileSync(path.join(docs(dir), 'state.json'), 'utf8')) as {
      state: object;
    };
    expect(state.state).not.toHaveProperty('looks');
    const again = await bootState(dir, { group: true, at: T0 + 2 * DAY });
    expect(missing(again)).toEqual([]);
    expect(again.read('menuLooks')).toEqual({ coverage: [], unknown: [] });
    expect(told(again)).toEqual([]);
    await again.core.stop();
  });
});
