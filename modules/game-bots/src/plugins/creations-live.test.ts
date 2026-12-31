/**
 * The creations as the parser and the state keep them on an instance (docs/game-bots.md §5.13,
 * §5.14, §6.2, §6.4): one a restart falls into, a story's picture, what an item made usable holds,
 * a refusal published, and the backfill at the start after the migration. Invented players and
 * items.
 */
import { FileRefusal } from '@megabottron1999/core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOLD_MS } from '#src/answer-watch.ts';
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
const MADE = 'La tua idea si materializza... hai generato ';
const ASK_NAME = "Inserisci il nome dell'oggetto che vuoi rendere usabile.";
const ASK_CONTENT =
  'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.';
const usable = (item: string, what = 'lo script'): string =>
  `Stai per rendere usabile l'oggetto ${item}. Questa operazione non può essere annullata e ${what} non potrà più essere modificato. Sei sicuro?`;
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
    // Theirs once: nothing waits any more, at the next start neither.
    await back.core.stop();
    const again = await bootState(d, { group: true, at: T0 + 7 * MIN });
    await again.group(BOT, CREATED);
    again.clock.advance(HOLD_MS);
    expect(again.of('loregame.generated')).toMatchObject([{ name: 'La zuppa', player: null }]);
    await again.core.stop();
  });

  it('is given its player by a message sent before it, its confirmation heard after', async () => {
    const d = path.join(dir, 'confirmed-after');
    const run = await bootState(d, { group: true });
    // One the bot had answered, its flow open; one it had not; one whose content was sent.
    const bob = await run.group('bob', '/generaoggetto');
    await run.group(BOT, "Inserisci il nome dell'oggetto.", { replyTo: bob });
    const carol = await run.group('carol', '/generaguardiano');
    const dave = await run.group('dave', '/generautilizzo');
    await run.group(BOT, "Inserisci il nome dell'oggetto che vuoi rendere usabile.", {
      replyTo: dave,
    });
    await run.group('dave', 'un ramo');
    await run.group(BOT, ASK_CONTENT, { replyTo: dave });
    const content = await run.group('dave', 'Ciao a chi mi usa.');
    await run.core.stop();
    const back = await bootState(d, { group: true, at: T0 + 6 * MIN });
    await back.group(BOT, "Stai per generare l'oggetto una pigna. Sei sicuro?", { replyTo: bob });
    await back.group(BOT, `${MADE}una pigna [B1] [cibo]!`);
    await back.group(BOT, 'Inserisci il nome del guardiano senza emoji.', { replyTo: carol });
    await back.group(BOT, 'Stai per generare il guardiano Gino 🐸. Sei sicuro?', {
      replyTo: carol,
    });
    await back.group(BOT, `${MADE}il guardiano Gino 🐸 [L3]!`);
    await back.group(BOT, usable('un ramo', 'il messaggio'), { replyTo: dave });
    await back.group(BOT, 'Oggetto reso usabile con successo!');
    expect(back.of('loregame.generated')).toMatchObject([
      { kind: 'item', player: { username: 'bob' }, tags: ['cibo'], level: null },
      { kind: 'guardian', player: { username: 'carol' } },
      {
        kind: 'utility',
        name: 'un ramo',
        player: { username: 'dave' },
        content: { message: content, kind: 'text', text: 'Ciao a chi mi usa.' },
      },
    ]);
    expect(back.read('creations', { kind: 'item' })).toMatchObject([{ tags: ['cibo'] }]);
    await back.core.stop();
  });

  it('is kept whole, of no one, when whose it is cannot be told', async () => {
    const run = await bootState(path.join(dir, 'no-one'), { photos: true });
    // A confirmation of a message not heard: what it says is kept.
    await run.group(BOT, 'Stai per generare una nuova storia che recita: "Piove.". Sei sicuro?', {
      replyTo: '1',
    });
    const photo = { data: jpeg(7), mime: 'image/jpeg' };
    const story = await run.group(BOT, `${MADE}una nuova storia [B1]!`, { photo });
    const pigna = await run.group(BOT, `${MADE}una pigna [B1]!`);
    await run.group(BOT, CREATED);
    // Each held a moment, for what may be heard late.
    expect(run.of('loregame.generated')).toEqual([]);
    run.clock.advance(HOLD_MS);
    await run.fetched();
    expect(run.read('creations')).toMatchObject([
      {
        id: `${GROUP}/${story}`,
        text: 'Piove.',
        media: [{ id: mediaIdOf(jpeg(7)) }],
        author: { player: null },
      },
      { id: `${GROUP}/${pigna}`, name: 'una pigna', author: { player: null, via: 'seen' } },
      { kind: 'recipe', name: 'La zuppa', gives: null, author: { player: null } },
    ]);
    expect(run.read('catalogue')).toMatchObject({ 'una pigna': { via: 'generated' } });
    expect(run.read('recipe', { name: 'La zuppa' })).toMatchObject({ ingredients: [] });
    expect(run.read('get', { path: 'players' })).toEqual({});
    expect(run.of('loregame-state.refused')).toEqual([]);
    await run.core.stop();
  });

  it('is no one’s after them, and kept all the same', async () => {
    const d = path.join(dir, 'late');
    const run = await bootState(d, { group: true });
    await previewed(run);
    await run.core.stop();
    const back = await bootState(d, { group: true, at: T0 + 16 * MIN });
    await back.group(BOT, CREATED);
    back.clock.advance(HOLD_MS);
    expect(back.of('loregame.generated')).toMatchObject([
      { kind: 'recipe', name: 'La zuppa', player: null, owner: false, cost: 60 },
    ]);
    await back.core.stop();
  });
});

describe('a creation whose messages come out of order', () => {
  /** Hears `messages` in the group, each `[id, sender, text, replyTo]`, at one time. */
  const hear = async (run: Run, messages: [string, string, string, string?][]): Promise<void> => {
    for (const [id, senderUsername, text, replyTo] of messages)
      run.account.hear({
        chat: GROUP,
        id,
        senderUsername,
        text,
        time: run.clock.now(),
        ...(replyTo === undefined ? {} : { replyTo }),
      });
    await run.settle();
  };
  const PIGNA = "Stai per generare l'oggetto una pigna. Sei sicuro?";

  it('waits a moment for its confirmation, its command or its preview', async () => {
    const run = await bootState(path.join(dir, 'order'), { group: true });
    // The outcome first; then the confirmation; the command last.
    await hear(run, [
      ['4', BOT, `${MADE}una pigna [B1]!`],
      ['3', BOT, PIGNA, '1'],
    ]);
    expect(run.of('loregame.generated')).toEqual([]);
    await hear(run, [['1', 'bob', '/generaoggetto']]);
    expect(run.of('loregame.generated')).toMatchObject([
      { name: 'una pigna', player: { username: 'bob' }, confirmation: '3', answer: '4' },
    ]);
    await hear(run, [
      ['7', BOT, CREATED],
      ['6', BOT, PREVIEW, '5'],
    ]);
    expect(run.of('loregame.generated')[1]).toMatchObject({
      kind: 'recipe',
      player: { username: 'bob' },
      confirmation: '6',
      used: INGREDIENTS,
    });
    run.clock.advance(HOLD_MS);
    expect(run.of('loregame.generated')).toHaveLength(2);
    await run.core.stop();
  });

  it('a recipe’s outcome told with its preview edited a second later is its', async () => {
    const run = await bootState(path.join(dir, 'edited'), { group: true });
    const asked = await run.group('bob', '/generaricetta');
    const id = await run.group(BOT, PREVIEW, { replyTo: asked });
    const time = run.clock.now();
    run.clock.advance(1000);
    await run.edit(id, PREVIEW, { replyTo: asked, time });
    run.account.hear({
      chat: GROUP,
      id: String(Number(id) + 1),
      senderUsername: BOT,
      text: CREATED,
      time,
    });
    await run.settle();
    expect(run.of('loregame.generated')).toMatchObject([{ player: { username: 'bob' } }]);
    await run.core.stop();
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
  it('is kept: a message’s words, not sure to be it where the bot names another kind', async () => {
    const run = await bootState(path.join(dir, 'content'), { group: true });
    for (const [item, what] of [
      ['una pigna', 'il messaggio'],
      ['un ramo', "l'audio"],
    ]) {
      const asked = await run.group('bob', '/generautilizzo');
      await run.group(BOT, ASK_CONTENT, { replyTo: asked });
      await run.group('bob', 'Ciao a chi mi usa.');
      await run.group(
        BOT,
        `Stai per rendere usabile l'oggetto ${String(item)}. Questa operazione non può essere annullata e ${String(what)} non potrà più essere modificato. Sei sicuro?`,
        { replyTo: asked }
      );
      await run.group(BOT, 'Oggetto reso usabile con successo!');
      run.clock.advance(MIN);
      await run.settle();
    }
    expect(run.read('creations', { kind: 'utility' })).toMatchObject([
      { name: 'una pigna', content: { kind: 'text', text: 'Ciao a chi mi usa.', file: null } },
      { name: 'un ramo', content: { kind: 'text', text: 'Ciao a chi mi usa.', unsure: true } },
    ]);
    await run.core.stop();
  });
});

describe('the bytes of what an item made usable holds', () => {
  const data = Uint8Array.from([1, 2, 3, 4, 5]);
  const id = mediaIdOf(data);
  const script = { name: 'pigna.ts', mime: 'video/mp2t', size: data.length };
  type File = NonNullable<Parameters<Run['group']>[2]>;
  /** What the bot calls each kind. */
  const WHAT: Readonly<Record<string, string>> = {
    text: 'il messaggio',
    photo: "l'immagine",
    audio: "l'audio",
    voice: "l'audio",
    animation: 'la GIF',
    video: 'la GIF',
  };
  /** Bob makes `item` usable with the message `m`: its message's id. */
  const makes = async (run: Run, item: string, m: File, text = ''): Promise<string> => {
    const asked = await run.group('bob', '/generautilizzo');
    await run.group(BOT, ASK_NAME, { replyTo: asked });
    await run.group('bob', item);
    await run.group(BOT, ASK_CONTENT, { replyTo: asked });
    const message = await run.group('bob', text, m);
    const kind = m.photo === undefined ? m.media?.kind : 'photo';
    const what = WHAT[kind ?? 'text'] ?? 'lo script';
    await run.group(BOT, usable(item, what), { replyTo: asked });
    await run.group(
      BOT,
      what === 'lo script'
        ? 'Script installato con successo!'
        : 'Oggetto reso usabile con successo!'
    );
    await run.fetched();
    run.clock.advance(1000);
    return message;
  };
  const document = (file: typeof script, kind = 'file') => ({
    media: { kind } as NonNullable<File['media']>,
    document: file,
    file: { data, ...file },
  });
  const heldBy = (run: Run, name: string) => run.read('creation', { kind: 'utility', name });
  const kept = { saved: { state: 'kept', id } };

  it('are kept whatever they are, a script, an audio, a GIF or a photo, with its caption', async () => {
    const run = await bootState(path.join(dir, 'bytes'), { photos: true, files: [] });
    const mp3 = { name: 'pigna.mp3', mime: 'audio/mpeg', size: data.length };
    await makes(run, 'uno script', document(script), 'Il mio script');
    await makes(run, 'un audio', document(mp3, 'audio'));
    await makes(run, 'una voce', document({ ...mp3, name: '' }, 'voice'));
    await makes(run, 'un video', document({ ...mp3, name: '', mime: 'video/mp4' }, 'video'));
    await makes(run, 'una GIF', document({ ...mp3, mime: 'video/mp4' }, 'animation'));
    await makes(run, 'una foto', { photo: { data: jpeg(8), mime: 'image/jpeg' } }, 'Eccola');
    await makes(run, 'un testo', {}, 'Ciao.');
    expect(heldBy(run, 'uno script')).toMatchObject({
      content: { kind: 'script', text: 'Il mio script', file: script },
      saved: { state: 'kept', id, mime: 'video/mp2t', size: data.length, name: 'pigna.ts' },
    });
    for (const [name, kind] of [
      ['un audio', 'audio'],
      ['una voce', 'voice'],
      ['un video', 'video'],
      ['una GIF', 'animation'],
    ] as const)
      expect(heldBy(run, name)).toMatchObject({ content: { kind }, ...kept });
    expect(heldBy(run, 'una foto')).toMatchObject({
      content: { kind: 'photo', text: 'Eccola' },
      saved: { state: 'kept', id: mediaIdOf(jpeg(8)), mime: 'image/jpeg' },
    });
    expect(heldBy(run, 'un testo')).toMatchObject({ content: { kind: 'text', text: 'Ciao.' } });
    expect(heldBy(run, 'un testo')).not.toHaveProperty('saved');
    expect(run.read('media', { id })).toMatchObject({ ok: true, media: { data } });
    // Nothing told the owner: all is kept.
    expect(run.printed.filter((l) => l.includes('kept'))).toEqual([]);
    await run.core.stop();
  });

  it('are asked for again after a failure, and at the next start', async () => {
    const d = path.join(dir, 'bytes-again');
    const run = await bootState(d, { photos: true, files: [] });
    const message = await makes(run, 'una pigna', { ...document(script), file: 'a flood wait' });
    expect(heldBy(run, 'una pigna')).toMatchObject({
      saved: { state: 'wanted', id: null, why: 'a flood wait' },
    });
    run.clock.advance(MIN);
    await run.fetched();
    expect(heldBy(run, 'una pigna')).toMatchObject({ saved: { state: 'wanted' } });
    run.account.giveFile(GROUP, message, { data, ...script });
    run.clock.advance(10 * MIN);
    await run.fetched();
    expect(heldBy(run, 'una pigna')).toMatchObject(kept);
    const ramo = await makes(run, 'un ramo', { ...document(script), file: 'a flood wait' });
    await run.core.stop();
    const files = [{ chat: GROUP, message: ramo, file: { data, ...script } }];
    const back = await bootState(d, { at: T0 + 60 * MIN, photos: true, files });
    await back.fetched();
    expect(heldBy(back, 'un ramo')).toMatchObject(kept);
    await back.core.stop();
  });

  it('say why they are not kept, and tell the owner: too many, gone, nothing there', async () => {
    const d = path.join(dir, 'bytes-not');
    const over = { ...script, size: 9 };
    const run = await bootState(d, { photos: true, files: [], fileLimits: { file: 6, total: 6 } });
    const pigna = await makes(run, 'una pigna', document(over));
    expect(heldBy(run, 'una pigna')).toMatchObject({
      saved: { state: 'wanted', id: null, why: 'its 9 bytes are over the 6 a file may be' },
    });
    // Its size not told: the store's own refusal.
    const big = { data: new Uint8Array(9), mime: 'audio/mpeg', size: 9 };
    await makes(run, 'un ramo', { media: { kind: 'audio' }, file: big });
    expect(heldBy(run, 'un ramo')).toMatchObject({
      saved: { state: 'wanted', why: expect.stringMatching(/^not kept: .*over the/u) },
    });
    const gone = new FileRefusal('gone', 'no such message');
    await makes(run, 'un sasso', { ...document(script), file: gone });
    expect(heldBy(run, 'un sasso')).toMatchObject({
      saved: { state: 'gone', id: null, why: 'no such message' },
    });
    // What the account answers nothing for is found to hold nothing, and never asked again.
    await makes(run, 'un fiore', { media: { kind: 'contact' } });
    expect(heldBy(run, 'un fiore')).toMatchObject({ saved: { state: 'none', id: null } });
    expect(run.printed.filter((l) => l.includes('Not kept yet: what una pigna'))).toHaveLength(1);
    expect(run.printed.some((l) => l.includes('Not kept: what un sasso'))).toBe(true);
    expect(run.printed.some((l) => l.includes('Not kept: what un fiore'))).toBe(false);
    await run.core.stop();
    // Its room made: kept at the next start.
    const files = [{ chat: GROUP, message: pigna, file: { data, ...script } }];
    const back = await bootState(d, { at: T0 + 60 * MIN, photos: true, files });
    await back.fetched();
    expect(heldBy(back, 'una pigna')).toMatchObject(kept);
    expect(heldBy(back, 'un sasso')).toMatchObject({ saved: { state: 'gone' } });
    await back.core.stop();
  });

  it('wait for an account that offers `file`; a photo needs none', async () => {
    const run = await bootState(path.join(dir, 'bytes-photo'), { photos: true });
    await makes(run, 'una pigna', { media: { kind: 'file' }, document: script });
    expect(heldBy(run, 'una pigna')).toMatchObject({
      saved: { state: 'wanted', why: 'the account offers no `file`' },
    });
    await makes(run, 'una foto', { photo: { data: jpeg(9), mime: 'image/jpeg' } });
    expect(heldBy(run, 'una foto')).toMatchObject({ saved: { id: mediaIdOf(jpeg(9)) } });
    await run.core.stop();
  });
});

describe('a refusal in a flow', () => {
  it('is published whole in words never seen, of its player if it replies, else of each it could be', async () => {
    const run = await bootState(path.join(dir, 'unread'), { group: true });
    const unread = 'Oggi non mi va!\nTorna domani.';
    const asked = await run.group('bob', '/generaoggetto');
    await run.group(BOT, unread, { replyTo: asked });
    const ask = async (player: string) => {
      const command = await run.group(player, '/generaoggetto');
      const text = "Stai per generare l'oggetto una pigna. Sei sicuro?";
      await run.group(BOT, text, { replyTo: command });
    };
    await ask('bob');
    await ask('carol');
    await run.group(BOT, unread);
    // A format it reads, whatever it is the answer to: no refusal.
    await run.group(BOT, 'Accumulo non ancora sufficiente!\n\nIl tuo accumulo: 3/20');
    await run.group(BOT, "L'oggetto esiste già!");
    const both = [
      { player: { username: 'bob' }, owner: false },
      { player: { username: 'carol' }, owner: false },
    ];
    expect(run.of('loregame.flowRefused')).toMatchObject([
      { player: { username: 'bob' }, flow: 'item', step: 'unread', reason: 'other', text: unread },
      { player: null, step: 'unread', text: unread, among: both },
      { player: null, step: 'refusal', reason: 'exists', among: both },
    ]);
    expect(run.of('loregame-state.refused')).toEqual([]);
    await run.core.stop();
  });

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

describe('the migration to 0.86.0', () => {
  it('fetches the picture of every story, and what each item made usable of the log holds', async () => {
    const d = path.join(dir, 'migration-086');
    const run = await bootState(d, { group: true });
    const asked = await run.group('bob', '/generautilizzo');
    await run.group(BOT, "Inserisci il nome dell'oggetto che vuoi rendere usabile.", {
      replyTo: asked,
    });
    const file = { name: 'pigna.ts', mime: 'video/mp2t', size: 3 };
    const message = await run.group('bob', '', { media: { kind: 'file' }, document: file });
    await run.group(BOT, usable('una pigna'), { replyTo: asked });
    await run.group(BOT, 'Script installato con successo!');
    const since = await run.group('carol', '/generautilizzo');
    await run.group(BOT, "Inserisci il nome dell'oggetto che vuoi rendere usabile.", {
      replyTo: since,
    });
    const later = await run.group('carol', '', { media: { kind: 'file' }, document: file });
    await run.group(BOT, usable('un ramo'), { replyTo: since });
    await run.group(BOT, 'Script installato con successo!');
    const story = await run.group('bob', '/generastoria');
    await run.group(
      BOT,
      'Stai per generare una nuova storia che recita: "Un rospo ti guarda.". Sei sicuro?',
      { replyTo: story }
    );
    const told = await run.group(BOT, `${MADE}una nuova storia [B1]!`);
    await run.core.stop();
    const docs = docsOf(d);
    const kept = json(path.join(docs, 'state.json'));
    // As 0.85.0 kept them.
    for (const c of Object.values(kept.state.creations) as Record<string, unknown>[]) {
      // Its content not kept, but of one made since.
      if (c['name'] === 'una pigna') c['content'] = null;
      delete c['saved'];
    }
    fs.writeFileSync(path.join(docs, 'state.json'), JSON.stringify(kept));
    const { version } = json(path.join(docs, '_meta.json'));
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: version - 2 }));
    const data = Uint8Array.from([1, 2, 3]);
    const back = await bootState(d, {
      at: T0 + 60 * MIN,
      photos: true,
      given: [{ chat: GROUP, message: told, photo: { data: jpeg(4), mime: 'image/jpeg' } }],
      files: [message, later].map((m) => ({
        chat: GROUP,
        message: m,
        file: { data, ...file },
      })),
    });
    await back.fetched();
    expect(back.read('creations', { kind: 'story' })).toMatchObject([
      { media: [{ id: mediaIdOf(jpeg(4)), kind: 'image' }] },
    ]);
    expect(back.read('creations', { kind: 'utility' })).toMatchObject([
      {
        content: { chat: GROUP, message, kind: 'script', file },
        saved: { state: 'kept', id: mediaIdOf(data), name: 'pigna.ts' },
      },
      { name: 'un ramo', content: { message: later }, saved: { state: 'kept' } },
    ]);
    expect(back.of('loregame-state.created')).toEqual([]);
    await back.core.stop();
  });

  it('takes the contents of a seed of the exports, and the words a later one adds', async () => {
    const d = path.join(dir, 'seeded');
    const run = await bootState(d, { photos: true, files: [] });
    await run.core.stop();
    const at = new Date(T0).toISOString();
    const creation = (content: object, message: string) => ({
      kind: 'utility',
      name: `una pigna ${message}`,
      code: null,
      text: null,
      what: 'lo script',
      content: { chat: GROUP, media: null, ...content },
      at,
      chat: GROUP,
      message,
      author: { player: { id: '2000' }, via: 'seen' },
    });
    const seed = async (creations: object[], start: number) => {
      fs.writeFileSync(path.join(docsOf(d), 'creations-seed.json'), JSON.stringify({ creations }));
      const data = Uint8Array.from([1, 2, 3]);
      // The export tells of the file nothing but that there is one.
      const file = { data, name: 'pigna.ts', mime: 'video/mp2t', size: 3 };
      const files = [{ chat: GROUP, message: '40', file }];
      const back = await bootState(d, { at: T0 + start * MIN, photos: true, files });
      await back.fetched();
      const read = back.read('creations', { kind: 'utility' });
      await back.core.stop();
      return read;
    };
    const script = creation({ message: '40', kind: 'other', text: null, file: null }, '50');
    expect(await seed([script, creation({ message: '41' }, '51')], 60)).toMatchObject([
      {
        content: { kind: 'script', file: { name: 'pigna.ts', mime: 'video/mp2t', size: 3 } },
        saved: { state: 'kept', name: 'pigna.ts' },
      },
      { content: { message: '41' }, saved: { state: 'none' } },
    ]);
    const words = creation({ message: '41', kind: 'text', text: 'Ciao.' }, '51');
    expect(await seed([words], 120)).toMatchObject([
      { saved: { state: 'kept' } },
      { content: { message: '41', kind: 'text', text: 'Ciao.' } },
    ]);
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
    fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify({ version: version - 3 }));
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
