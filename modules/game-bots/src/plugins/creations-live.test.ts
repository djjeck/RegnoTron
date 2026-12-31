/**
 * The creations as the parser and the state keep them on an instance (docs/game-bots.md §5.13,
 * §5.14, §6.2, §6.4): one a restart falls into, a story's picture, what an item made usable holds,
 * a refusal published, and the backfill at the start after the migration. Invented players and
 * items.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mediaIdOf } from '#src/media.ts';
import { bootState, GROUP, MIN, T0 } from '#test/state-run.ts';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creations-live-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

type Run = Awaited<ReturnType<typeof bootState>>;
const BOT = 'LoreGameBot';
const jpeg = (n: number): Uint8Array =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, n]);
const docsOf = (d: string): string => path.join(d, 'data', 'instances', 'loregame-state');
const json = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

const PREVIEW = [
  '/ricetta La zuppa',
  '',
  '@bob, prendi in mano:',
  '- una rapa [B1] x1',
  '- una pentola [B2] [usabile] x1',
  '- un mestolo [B1] x1',
  '',
  'e mescoli.',
  '',
  'Ottieni: 1x il brodo segreto [L2]!',
  '',
  'Costo: 60₭',
].join('\n');
const CREATED = 'La tua idea si materializza... hai creato la ricetta La zuppa! Hai consumato 60₭.';
const INGREDIENTS = [
  { item: 'una rapa', rarity: 'B1', tags: [] },
  { item: 'una pentola', rarity: 'B2', tags: ['usabile'] },
  { item: 'un mestolo', rarity: 'B1', tags: [] },
];

/** Bob asks for a recipe in the group, and is shown its preview: its message id. */
const previewed = async (run: Run): Promise<string> => {
  const asked = await run.group('bob', '/generaricetta');
  return run.group(BOT, PREVIEW, { replyTo: asked });
};

describe('a creation a restart falls into', () => {
  it('is published with its player, its confirmation heard before, within its 15 minutes', async () => {
    const d = path.join(dir, 'restart');
    const run = await bootState(d, { group: true });
    const recipe = await previewed(run);
    const asked = await run.group('carol', '/generaoggetto');
    const confirmation = await run.group(
      BOT,
      "Stai per generare l'oggetto una pigna. Sei sicuro?",
      { replyTo: asked }
    );
    await run.core.stop();
    const back = await bootState(d, { group: true, at: T0 + 6 * MIN });
    await back.group(BOT, 'La tua idea si materializza... hai generato una pigna [B1]!');
    await back.group(BOT, CREATED);
    expect(back.of('loregame.generated')).toMatchObject([
      { kind: 'item', name: 'una pigna', player: { username: 'carol' }, confirmation },
      { kind: 'recipe', name: 'La zuppa', player: { username: 'bob' }, confirmation: recipe },
    ]);
    // Told once: nothing waits any more, at the next start neither.
    await back.core.stop();
    const again = await bootState(d, { group: true, at: T0 + 7 * MIN });
    await again.group(BOT, CREATED);
    expect(again.of('loregame.generated')).toEqual([]);
    await again.core.stop();
  });

  it('is no one’s after them', async () => {
    const d = path.join(dir, 'late');
    const run = await bootState(d, { group: true });
    await previewed(run);
    await run.core.stop();
    const back = await bootState(d, { group: true, at: T0 + 16 * MIN });
    await back.group(BOT, CREATED);
    expect(back.of('loregame.generated')).toEqual([]);
    await back.core.stop();
  });
});

describe('a story’s picture', () => {
  const STORY = 'Un rospo ti guarda.';
  const story = async (run: Run, photo?: Uint8Array | string): Promise<string> => {
    const asked = await run.group('bob', '/generastoria');
    await run.group(
      BOT,
      `Stai per aggiungere una storia per la stagione Il Bosco Inventato [B1] che recita: "${STORY}". Sei sicuro?`,
      { replyTo: asked }
    );
    return run.group(
      BOT,
      'La tua idea si materializza... hai generato una nuova storia [B1]!',
      photo === undefined
        ? {}
        : { photo: typeof photo === 'string' ? photo : { data: photo, mime: 'image/jpeg' } }
    );
  };
  const mediaOf = (run: Run) =>
    (run.read('creation', { kind: 'story', text: STORY }) as { media?: unknown[] }).media;

  it('is fetched from its outcome and kept in its creation, its bytes by its id', async () => {
    const run = await bootState(path.join(dir, 'story'), { photos: true });
    const message = await story(run, jpeg(5));
    await run.fetched();
    expect(run.of('loregame.generated')).toMatchObject([{ kind: 'story', media: 'photo' }]);
    const id = mediaIdOf(jpeg(5));
    expect(mediaOf(run)).toMatchObject([
      { id, kind: 'image', source: { chat: GROUP, message, via: 'creation' } },
    ]);
    expect(run.read('media', { id })).toMatchObject({ ok: true, media: { data: jpeg(5) } });
    await run.core.stop();
  });

  it('is asked for again at a start, when not fetched; none for a story without one', async () => {
    const d = path.join(dir, 'story-again');
    const run = await bootState(d, { photos: true });
    const message = await story(run, 'not connected');
    await run.fetched();
    expect(mediaOf(run)).toMatchObject([{ id: null, kind: 'unknown' }]);
    await run.core.stop();
    const photo = { data: jpeg(6), mime: 'image/jpeg' };
    const back = await bootState(d, {
      at: T0 + 60 * MIN,
      photos: true,
      given: [{ chat: GROUP, message, photo }],
    });
    await back.fetched();
    expect(mediaOf(back)).toMatchObject([{ id: mediaIdOf(jpeg(6)), kind: 'image' }]);
    await back.core.stop();
    const plain = await bootState(path.join(dir, 'story-plain'), { photos: true });
    await story(plain);
    await plain.fetched();
    expect(plain.of('loregame.generated')).toMatchObject([{ media: null }]);
    expect(mediaOf(plain)).toBeUndefined();
    await plain.core.stop();
  });
});

describe('what an item made usable holds', () => {
  const ASK =
    'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.';
  it('is kept: a message’s words, where the bot took a message; else its kind alone', async () => {
    const run = await bootState(path.join(dir, 'content'), { group: true });
    for (const [item, what] of [
      ['una pigna', 'il messaggio'],
      ['un ramo', "l'audio"],
    ]) {
      const asked = await run.group('bob', '/generautilizzo');
      await run.group(BOT, ASK, { replyTo: asked });
      await run.group('bob', 'Ciao a chi mi usa.');
      await run.group(
        BOT,
        `Stai per rendere usabile l'oggetto ${String(item)}. Questa operazione non può essere annullata e ${String(what)} non potrà più essere modificato. Sei sicuro?`,
        { replyTo: asked }
      );
      await run.group(BOT, 'Oggetto reso usabile con successo!');
      run.clock.advance(MIN);
    }
    expect(run.read('creations', { kind: 'utility' })).toMatchObject([
      { name: 'una pigna', content: { kind: 'text', text: 'Ciao a chi mi usa.', file: null } },
      { name: 'un ramo', content: { kind: 'text', text: null } },
    ]);
    await run.core.stop();
  });
});

describe('a refusal in a flow', () => {
  it('is published after its confirmation too, with its amounts, and opens or closes no flow', async () => {
    const run = await bootState(path.join(dir, 'refused'), { group: true });
    await previewed(run);
    const flows = run.of('loregame.flow').length;
    const message = await run.group(BOT, 'Devi avere almeno 60 ₭!');
    expect(run.of('loregame.flowRefused')).toMatchObject([
      {
        chat: GROUP,
        player: { username: 'bob' },
        owner: false,
        flow: 'recipe',
        step: 'refusal',
        reason: 'coins',
        coins: 60,
        cost: 60,
        command: false,
        message,
      },
    ]);
    expect(run.of('loregame.flow')).toHaveLength(flows);
    expect(run.of('loregame-state.refused')).toEqual([]);
    await run.core.stop();
  });
});

describe('the migration to 0.85.0', () => {
  /** A state kept as before it: the recipe with no ingredients, a store version behind. */
  const before = async (d: string): Promise<{ docs: string; kept: { state: object } }> => {
    const run = await bootState(d, { group: true });
    await previewed(run);
    await run.group(BOT, CREATED);
    await run.group(
      BOT,
      '@bob, ecco le ricette a tua disposizione:\n- La zuppa [L2] [manca 3]\n- La torta [L1] [manca 2]'
    );
    await run.core.stop();
    const docs = docsOf(d);
    const kept = json(path.join(docs, 'state.json'));
    kept.state.recipes['La zuppa'].ingredients = [];
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const { version } = json(path.join(docs, '_meta.json'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: version - 1 }));
    return { docs, kept };
  };

  it('fills a recipe’s ingredients from the log at the next start, once, and nothing else', async () => {
    const d = path.join(dir, 'backfill');
    const { docs, kept } = await before(d);
    const back = await bootState(d, { group: true, at: T0 + 60 * MIN });
    const state = back.read('get') as { recipes: Record<string, { ingredients: unknown[] }> };
    expect(state.recipes['La zuppa']?.ingredients).toEqual(INGREDIENTS);
    expect(state.recipes['La torta']?.ingredients).toEqual([]);
    expect({ ...state, recipes: null }).toEqual({ ...kept.state, recipes: null });
    expect(back.read('recipe', { name: 'La zuppa' })).toMatchObject({
      made: null,
      gives: { item: 'il brodo segreto', rarity: 'L2' },
    });
    // History: nothing created nor catalogued anew.
    for (const type of ['created', 'itemsCatalogued', 'discovery'])
      expect(back.of(`loregame-state.${type}`)).toEqual([]);
    await back.core.stop();
    expect(fs.existsSync(path.join(docs, 'creations-backfill.json'))).toBe(false);
    const again = await bootState(d, { group: true, at: T0 + 61 * MIN });
    expect(again.printed.some((l) => l.includes('creations-backfill taken'))).toBe(false);
    expect(again.read('get')).toEqual(state);
    await again.core.stop();
  });

  it('starts all the same without its log, the state as it was', async () => {
    const d = path.join(dir, 'no-log');
    const { kept } = await before(d);
    fs.rmSync(path.join(d, 'events'), { recursive: true });
    const back = await bootState(d, { group: true, at: T0 + 60 * MIN });
    expect(back.read('get', { path: 'recipes' })).toEqual(
      (kept.state as { recipes: unknown }).recipes
    );
    expect(back.printed.some((l) => l.includes('creations-backfill taken'))).toBe(true);
    await back.core.stop();
  });
});
