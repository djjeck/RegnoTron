/**
 * What the items made usable hold, on an instance (docs/game-bots.md §5.13, §6.9), whatever the
 * order their messages are heard in: two players' flows at once in one group, a file heard after
 * the bot's answer to it, one never heard and looked for by its id, and creations kept wrong put
 * right. Invented players, items and words.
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'utility-live-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

type Run = Awaited<ReturnType<typeof bootState>>;
/** A message, but its time: heard as it is told. */
type Heard = Omit<Parameters<Run['account']['hear']>[0], 'time'>;

const BOT = 'LoreGameBot';
const DM = '@LoreGameBot';
const ASK_NAME = "Inserisci il nome dell'oggetto che vuoi rendere usabile.";
const ASK_CONTENT =
  'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.';
const WORK = 'Elaborazione del file in corso...';
const ran = (said: string) =>
  `Script compilato con successo! Di seguito il risultato di esecuzione: ${said}`;
const usable = (item: string, what: string): string =>
  `Stai per rendere usabile l'oggetto ${item}. Questa operazione non può essere annullata e ${what} non potrà più essere modificato. Sei sicuro?`;
const OBJECT = 'Oggetto reso usabile con successo!';
const SCRIPT = 'Script installato con successo!';
const DATA = Uint8Array.from([1, 2, 3]);
const script = { name: 'pigna.ts', mime: 'video/mp2t', size: DATA.length };
const file = { media: { kind: 'file' as const }, document: script };

/** Two flows at once, in the order sent: bob's holds a text, carol's a script; ids from `base`. */
const twoFlows = (base: number, tag: string): Heard[] => {
  const at = (n: number) => String(base + n);
  const said = (n: number, senderUsername: string, text: string, m: Partial<Heard> = {}) => ({
    chat: GROUP,
    id: at(n),
    senderUsername,
    text,
    ...m,
  });
  return [
    said(1, 'bob', '/generautilizzo'),
    said(2, BOT, ASK_NAME, { replyTo: at(1) }),
    said(3, 'bob', 'bottone'),
    said(4, BOT, ASK_CONTENT, { replyTo: at(1) }),
    said(5, 'carol', '/generautilizzo'),
    said(6, BOT, ASK_NAME, { replyTo: at(5) }),
    said(7, 'carol', 'quaderno'),
    said(8, BOT, ASK_CONTENT, { replyTo: at(5) }),
    said(9, 'carol', '', file),
    said(10, BOT, WORK, { replyTo: at(5) }),
    said(11, BOT, ran('uno'), { replyTo: at(5) }),
    said(12, BOT, usable(`un quaderno ${tag}`, 'lo script'), { replyTo: at(5) }),
    said(13, BOT, ran('due')),
    said(14, 'bob', 'Fa clic, e basta.'),
    said(15, BOT, usable(`un bottone ${tag}`, 'il messaggio'), { replyTo: at(1) }),
    said(16, BOT, OBJECT),
    said(17, BOT, SCRIPT),
  ];
};
const hear = async (run: Run, messages: readonly Heard[]): Promise<void> => {
  for (const m of messages) run.account.hear({ ...m, time: run.clock.now() });
  await run.settle();
};
const held = (run: Run, name: string) =>
  run.read('creation', { kind: 'utility', name }) as {
    id: string;
    content: Record<string, unknown> | null;
    sought?: Record<string, unknown>;
    saved?: Record<string, unknown>;
  };
/** Both are right: each its outcome, its content and its trial runs, and nothing unsure. */
const right = (run: Run, base: number, tag: string): void => {
  const at = (n: number) => String(base + n);
  const quaderno = held(run, `un quaderno ${tag}`);
  expect(quaderno).toMatchObject({
    id: `${GROUP}/${at(17)}`,
    author: { player: { username: 'carol' } },
    content: {
      message: at(9),
      kind: 'script',
      file: script,
      output: ran('uno'),
      outputs: [{ message: at(13), text: ran('due') }],
    },
  });
  const bottone = held(run, `un bottone ${tag}`);
  expect(bottone).toMatchObject({
    id: `${GROUP}/${at(16)}`,
    author: { player: { username: 'bob' } },
    content: { message: at(14), kind: 'text', text: 'Fa clic, e basta.' },
  });
  expect(bottone.content).not.toHaveProperty('output');
  expect(bottone.content).not.toHaveProperty('outputs');
  for (const c of [quaderno, bottone]) {
    expect(c.content).not.toHaveProperty('unsure');
    expect(c).not.toHaveProperty('sought');
  }
};

describe('two players’ items made usable at once', () => {
  /** Hears both flows in each of `orders`, on one instance, and expects them right each time. */
  const inEach = async (name: string, orders: ((all: Heard[]) => Heard[])[]): Promise<void> => {
    const run = await bootState(path.join(dir, name), { group: true });
    for (const [i, order] of orders.entries()) {
      const base = 1000 + i * 100;
      await hear(run, order(twoFlows(base, String(i))));
      run.clock.advance(HOLD_MS);
      await run.settle();
      right(run, base, String(i));
      run.clock.advance(31 * MIN);
    }
    // Each outcome published once.
    expect(run.of('loregame.generated')).toHaveLength(2 * orders.length);
    expect(run.of('loregame-state.refused')).toEqual([]);
    await run.core.stop();
  };
  const count = twoFlows(0, '').length;

  it('are each told right, each message heard at every place among the others', async () => {
    const places = Array.from({ length: count }, (_, i) => i);
    for (const from of places)
      await inEach(
        `from-${String(from)}`,
        places.map((to) => (all) => {
          const [moved] = all.splice(from, 1) as [Heard];
          return all.toSpliced(to, 0, moved);
        })
      );
  }, 120_000);

  it('are each told right in any order at all, shuffled', async () => {
    // A fixed sequence: the same orders at each run.
    let seed = 7;
    const random = (below: number): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const shuffled = (all: Heard[]): Heard[] => {
      for (let j = all.length - 1; j > 0; j -= 1) {
        const k = random(j + 1);
        [all[j], all[k]] = [all[k] as Heard, all[j] as Heard];
      }
      return all;
    };
    for (const n of [1, 2, 3, 4, 5])
      await inEach(`shuffled-${String(n)}`, Array(20).fill(shuffled));
  }, 120_000);

  it('are told at once when nothing is missing', async () => {
    const run = await bootState(path.join(dir, 'at-once'), { group: true });
    await hear(run, twoFlows(0, 'x'));
    right(run, 0, 'x');
    await run.core.stop();
  });

  it('two scripts at once: a trial run replying to nothing is kept with each, not sure', async () => {
    const run = await bootState(path.join(dir, 'two-scripts'), { group: true });
    const flow = (base: number, who: string) => [
      { chat: GROUP, id: String(base), senderUsername: who, text: '/generautilizzo' },
      {
        chat: GROUP,
        id: String(base + 1),
        senderUsername: BOT,
        text: ASK_CONTENT,
        replyTo: String(base),
      },
      { chat: GROUP, id: String(base + 2), senderUsername: who, text: '', ...file },
    ];
    const bot = (id: number, text: string, to?: number) => ({
      chat: GROUP,
      id: String(id),
      senderUsername: BOT,
      text,
      ...(to === undefined ? {} : { replyTo: String(to) }),
    });
    await hear(run, [
      ...flow(10, 'bob'),
      ...flow(20, 'carol'),
      bot(30, ran('chi sa')),
      bot(31, usable('un ramo', 'lo script'), 10),
      bot(32, usable('una foglia', 'lo script'), 20),
    ]);
    // Her button first: her outcome, though he was asked before.
    const pressed = { ...bot(32, usable('una foglia', 'lo script'), 20), time: run.clock.now() };
    run.account.hearEdit({ ...pressed, edited: run.clock.now(), buttons: [] });
    await hear(run, [bot(33, SCRIPT), bot(34, SCRIPT)]);
    const outputs = [{ message: '30', text: ran('chi sa'), unsure: true }];
    expect(held(run, 'una foglia')).toMatchObject({
      id: `${GROUP}/33`,
      content: { message: '22', outputs },
    });
    expect(held(run, 'un ramo')).toMatchObject({
      id: `${GROUP}/34`,
      content: { message: '12', outputs },
    });
    await run.core.stop();
  });
});

describe('a content heard late', () => {
  it('is told anew after its outcome was published, its bytes fetched; one restarted between too', async () => {
    const d = path.join(dir, 'late');
    const run = await bootState(d, { photos: true, files: [] });
    const all = twoFlows(0, 'x');
    const [sent] = all.splice(8, 1) as [Heard];
    await hear(run, all);
    // Held for it, but a moment only.
    expect(run.of('loregame.generated')).toMatchObject([{ name: 'un bottone x' }]);
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(run.of('loregame.generated')).toMatchObject([
      { name: 'un bottone x' },
      {
        name: 'un quaderno x',
        content: null,
        sought: { chat: GROUP, after: '8', before: '12', not: ['10', '11'], output: ran('uno') },
      },
    ]);
    run.account.giveFile(GROUP, '9', { data: DATA, ...script });
    await hear(run, [sent]);
    await run.fetched();
    expect(run.of('loregame.content')).toMatchObject([
      { name: 'un quaderno x', answer: '17', content: { message: '9', kind: 'script' } },
    ]);
    right(run, 0, 'x');
    expect(held(run, 'un quaderno x').saved).toMatchObject({ state: 'kept', name: 'pigna.ts' });
    // Nothing more to tell of it.
    await hear(run, [{ chat: GROUP, id: '30', senderUsername: 'carol', text: 'fatto' }]);
    expect(run.of('loregame.content')).toHaveLength(1);
    // An outcome held when it stops is told at the next start.
    run.clock.advance(MIN);
    await hear(run, twoFlows(100, 'y').slice(0, 11));
    await hear(run, [{ chat: GROUP, id: '117', senderUsername: BOT, text: SCRIPT }]);
    await run.core.stop();
    const back = await bootState(d, { photos: true, files: [], at: T0 + 5 * MIN });
    expect(back.of('loregame.generated')).toEqual([]);
    back.clock.advance(HOLD_MS);
    expect(back.of('loregame.generated')).toMatchObject([{ kind: 'utility', answer: '117' }]);
    await back.core.stop();
  });

  it('is never the item’s name, nor of another kind: not sure, until found', async () => {
    const run = await bootState(path.join(dir, 'kinds'), { group: true });
    const all = twoFlows(0, 'x');
    // Carol wrote a word before her file, never heard; bob's text neither.
    const word = { chat: GROUP, id: '9', senderUsername: 'carol', text: 'eccolo' };
    await hear(run, [...all.slice(0, 8), word, ...all.slice(9, 13), ...all.slice(14)]);
    run.clock.advance(HOLD_MS);
    await run.settle();
    expect(held(run, 'un quaderno x')).toMatchObject({
      content: { message: '9', text: 'eccolo', unsure: true },
      sought: { state: 'wanted', output: ran('uno') },
    });
    expect(held(run, 'un bottone x')).toMatchObject({
      content: null,
      sought: { after: '4', before: '15', state: 'none', why: expect.stringContaining('words') },
    });
    await run.core.stop();
  });

  it('of several that could be it, is the first after the question, the others kept', async () => {
    const run = await bootState(path.join(dir, 'several'), { photos: true, files: [] });
    const second = { data: Uint8Array.from([9]), name: 'due.ts', mime: 'text/plain', size: 1 };
    run.account.giveFile(GROUP, '9', { data: DATA, ...script });
    run.account.giveFile(GROUP, '10', second);
    const all = twoFlows(0, 'x').filter((m) => m.id !== '10');
    const document = { name: 'due.ts', mime: 'text/plain', size: 1 };
    all.splice(9, 0, { ...all[8], id: '10', document } as Heard);
    await hear(run, all);
    await run.fetched();
    expect(held(run, 'un quaderno x')).toMatchObject({
      content: {
        message: '9',
        unsure: true,
        others: [{ message: '10', file: document, kept: mediaIdOf(second.data) }],
      },
      saved: { state: 'kept', id: mediaIdOf(DATA) },
    });
    expect(run.read('media', { id: mediaIdOf(second.data) })).toMatchObject({
      ok: true,
      media: { mime: 'text/plain' },
    });
    // The bot asked again between: the later alone.
    const again = twoFlows(100, 'y').filter((m) => m.id !== '110');
    const error = 'Errore durante la compilazione dello script, riprova: una virgola';
    again.splice(
      9,
      1,
      { chat: GROUP, id: '110', senderUsername: BOT, text: error, replyTo: '105' },
      { ...again[8], id: '111' } as Heard
    );
    run.clock.advance(31 * MIN);
    await hear(run, again);
    expect(held(run, 'un quaderno y').content).toMatchObject({ message: '111' });
    expect(held(run, 'un quaderno y').content).not.toHaveProperty('unsure');
    await run.core.stop();
  });
});

describe('a content never heard', () => {
  /** The two flows but carol's file, her outcome published: what `files` and `photos` hold. */
  const unheard = async (run: Run, what = 'lo script', outcome = SCRIPT): Promise<void> => {
    const all = twoFlows(0, 'x').filter((m) => m.id !== '9');
    const at = all.findIndex((m) => m.id === '12');
    all[at] = { ...(all[at] as Heard), text: usable('un quaderno x', what) };
    all[all.length - 1] = { ...(all.at(-1) as Heard), text: outcome };
    await hear(run, all);
    run.clock.advance(HOLD_MS);
    await run.settle();
    await run.fetched();
  };
  const sought = (run: Run) => held(run, 'un quaderno x');

  it('is found among the messages of its flow, not sure whose, its bytes kept', async () => {
    const run = await bootState(path.join(dir, 'found'), { photos: true, files: [] });
    run.account.giveFile(GROUP, '9', { data: DATA, ...script });
    await unheard(run);
    expect(sought(run)).toMatchObject({
      content: {
        message: '9',
        kind: 'script',
        file: script,
        text: null,
        via: 'search',
        unsure: true,
        output: ran('uno'),
        outputs: [{ message: '13' }],
      },
      saved: { state: 'kept', id: mediaIdOf(DATA) },
    });
    expect(sought(run)).not.toHaveProperty('sought');
    expect(run.printed.some((l) => l.includes('whose sender the account does not tell'))).toBe(
      true
    );
    await run.core.stop();
  });

  it('is not the picture of its item, a photo not sure to be its', async () => {
    const run = await bootState(path.join(dir, 'photo'), { photos: true, files: [] });
    const photo = { data: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 5]), mime: 'image/jpeg' };
    run.account.givePhoto(GROUP, '9', photo);
    await unheard(run, "l'immagine", OBJECT);
    expect(sought(run)).toMatchObject({ content: { message: '9', kind: 'photo', via: 'search' } });
    expect(run.read('itemPictures', { item: 'un quaderno x' })).toEqual([]);
    await run.core.stop();
  });

  it('is asked for again after a failure, and told the owner when no message holds it', async () => {
    const d = path.join(dir, 'again');
    const run = await bootState(d, { photos: true, files: [] });
    run.account.giveFile(GROUP, '9', 'a flood wait');
    await unheard(run);
    expect(sought(run)).toMatchObject({
      content: null,
      sought: { state: 'wanted', why: 'a flood wait' },
    });
    // One it may not download could be it: asked for at the next start.
    run.account.giveFile(GROUP, '9', new FileRefusal('too-large', 'too large'));
    run.clock.advance(MIN);
    await run.fetched();
    expect(sought(run)).toMatchObject({
      sought: { state: 'wanted', why: 'message 9: too large' },
    });
    expect(run.printed.some((l) => l.includes('Not found yet: what un quaderno x'))).toBe(true);
    await run.core.stop();
    const files = [{ chat: GROUP, message: '9', file: new FileRefusal('gone', 'no message') }];
    const back = await bootState(d, { at: T0 + 60 * MIN, photos: true, files });
    await back.fetched();
    expect(sought(back)).toMatchObject({
      content: null,
      sought: { state: 'none', why: 'none of the messages 8 to 12 holds it' },
    });
    expect(back.printed.some((l) => l.includes('Not found: what un quaderno x'))).toBe(true);
    await back.core.stop();
  });

  it('is not looked for without an account that offers `file`; sure in the owner’s own chat', async () => {
    const run = await bootState(path.join(dir, 'no-file'), { photos: true });
    await unheard(run);
    expect(sought(run)).toMatchObject({
      sought: { state: 'wanted', why: 'the account offers no `file`' },
    });
    await run.core.stop();
    const own = await bootState(path.join(dir, 'own'), { photos: true, files: [] });
    own.account.giveFile(DM, '5', { data: DATA, ...script });
    const bot = (id: string, text: string, replyTo?: string) => ({
      chat: DM,
      id,
      senderUsername: BOT,
      text,
      ...(replyTo === undefined ? {} : { replyTo }),
    });
    const alice = { chat: DM, senderUsername: 'alice', own: true };
    await hear(own, [
      { ...alice, id: '1', text: '/generautilizzo' },
      bot('2', ASK_NAME, '1'),
      { ...alice, id: '3', text: 'pigna' },
      bot('4', ASK_CONTENT, '1'),
      bot('6', WORK, '1'),
      bot('7', ran('mia')),
      bot('8', usable('una pigna', 'lo script'), '1'),
      bot('9', SCRIPT),
    ]);
    own.clock.advance(HOLD_MS);
    await own.settle();
    await own.fetched();
    expect(held(own, 'una pigna')).toMatchObject({
      content: { message: '5', via: 'search', output: ran('mia') },
    });
    expect(held(own, 'una pigna').content).not.toHaveProperty('unsure');
    // A photo, sure: the picture of its item too.
    const photo = { data: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 5]), mime: 'image/jpeg' };
    own.account.givePhoto(DM, '15', photo);
    await hear(own, [
      { ...alice, id: '11', text: '/generautilizzo' },
      bot('12', ASK_NAME, '11'),
      { ...alice, id: '13', text: 'ghianda' },
      bot('14', ASK_CONTENT, '11'),
      bot('16', usable('una ghianda', "l'immagine"), '11'),
      bot('17', OBJECT),
    ]);
    own.clock.advance(HOLD_MS);
    await own.settle();
    await own.fetched();
    expect(own.read('itemPictures', { item: 'una ghianda' })).toMatchObject([
      { creation: { player: { username: 'alice' }, picture: { id: mediaIdOf(photo.data) } } },
    ]);
    await own.core.stop();
  });
});

describe('the creations kept wrong', () => {
  const docs = (d: string) => path.join(d, 'data', 'instances', 'loregame-state');
  const json = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
  /** The state of `d` rewritten as `change` makes its creations, `back` store versions behind. */
  const rewritten = (
    d: string,
    back: number,
    change: (all: Record<string, Record<string, unknown>>) => Record<string, unknown>
  ): void => {
    const kept = json(path.join(docs(d), 'state.json'));
    kept.state.creations = change(kept.state.creations);
    fs.writeFileSync(path.join(docs(d), 'state.json'), JSON.stringify(kept));
    const { version } = json(path.join(docs(d), '_meta.json'));
    fs.writeFileSync(path.join(docs(d), '_meta.json'), JSON.stringify({ version: version - back }));
  };

  it('by the migration to 0.86.1, one whose message holds no file, or another kind, is looked for', async () => {
    const d = path.join(dir, 'migration');
    const run = await bootState(d, { group: true });
    await hear(run, twoFlows(0, 'x'));
    await run.core.stop();
    const text = { chat: GROUP, message: '14', media: null, kind: 'text', text: 'Ciao.' };
    rewritten(d, 1, (all) => {
      const quaderno = all[`${GROUP}/17`] as Record<string, unknown>;
      const typed = { chat: GROUP, message: '7', media: null };
      const none = { state: 'none', id: null };
      const mp3 = { name: 'a.mp3', mime: 'audio/mpeg', size: 1 };
      const kept = { state: 'kept', id: 'sha256:00', mime: 'audio/mpeg' };
      return {
        ...all,
        // Its typed name for its content, as 0.86.0 kept it.
        [`${GROUP}/17`]: { ...quaderno, content: typed, saved: none },
        [`${GROUP}/40`]: {
          ...quaderno,
          name: 'una foto',
          what: "l'immagine",
          message: '40',
          content: { ...typed, message: '30', kind: 'audio', file: mp3 },
          saved: kept,
        },
        // A text whose words are not known, and one known: nothing to look for.
        [`${GROUP}/50`]: {
          ...quaderno,
          name: 'un testo',
          what: 'il messaggio',
          message: '50',
          content: { ...typed, message: '48' },
          saved: none,
        },
        [`${GROUP}/60`]: {
          ...quaderno,
          name: 'un altro',
          what: 'il messaggio',
          message: '60',
          content: text,
        },
      };
    });
    const files = [{ chat: GROUP, message: '9', file: { data: DATA, ...script } }];
    const photo = { data: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 7]), mime: 'image/jpeg' };
    const given = [{ chat: GROUP, message: '33', photo }];
    const back = await bootState(d, { at: T0 + 60 * MIN, photos: true, files, given });
    await back.fetched();
    expect(held(back, 'un quaderno x')).toMatchObject({
      content: { message: '9', via: 'search', unsure: true },
      saved: { state: 'kept', name: 'pigna.ts' },
    });
    // The picture found; the audio first taken for it, whose bytes are kept, beside it.
    expect(held(back, 'una foto')).toMatchObject({
      content: { message: '33', kind: 'photo', others: [{ message: '30', kept: 'sha256:00' }] },
      saved: { state: 'kept', id: mediaIdOf(photo.data) },
    });
    expect(held(back, 'un testo')).toMatchObject({
      content: { message: '48' },
      saved: { state: 'none' },
    });
    expect(held(back, 'un testo')).not.toHaveProperty('sought');
    expect(held(back, 'un altro').content).toEqual(text);
    expect(back.of('loregame-state.created')).toEqual([]);
    await back.core.stop();
    // Done once.
    const files2 = [{ chat: GROUP, message: '9', file: 'not asked again' }];
    const again = await bootState(d, { at: T0 + 90 * MIN, photos: true, files: files2 });
    await again.fetched();
    expect(held(again, 'un quaderno x').saved).toMatchObject({ state: 'kept' });
    await again.core.stop();
  });

  it('by a seed’s corrections, take each other’s outcome, a rebuild too', async () => {
    const d = path.join(dir, 'corrected');
    const run = await bootState(d, { group: true });
    await hear(run, twoFlows(0, 'x'));
    await run.core.stop();
    // As 0.86.0 kept them, its log too: each the other's outcome, its typed name for its content.
    const typed = (message: string) => ({ chat: GROUP, message, media: null, kind: 'text' });
    const wrong = {
      'un quaderno x': { answer: '16', content: { ...typed('7'), text: 'quaderno', unsure: true } },
      'un bottone x': {
        answer: '17',
        content: { ...typed('3'), text: 'bottone', output: ran('due') },
      },
    } as const;
    for (const f of fs.readdirSync(path.join(d, 'events'))) {
      const at = path.join(d, 'events', f);
      const lines = fs.readFileSync(at, 'utf8').trim().split('\n');
      const told = lines.map((l) => {
        const e = JSON.parse(l);
        return e.type === 'loregame.generated'
          ? JSON.stringify({ ...e, ...wrong[e.name as keyof typeof wrong] })
          : l;
      });
      fs.writeFileSync(at, `${told.join('\n')}\n`);
    }
    const swap = (all: Record<string, Record<string, unknown>>) => {
      const quaderno = all[`${GROUP}/17`];
      const bottone = all[`${GROUP}/16`];
      const { content: q } = wrong['un quaderno x'];
      const { content: b } = wrong['un bottone x'];
      return {
        [`${GROUP}/16`]: { ...quaderno, message: '16', content: q },
        [`${GROUP}/17`]: { ...bottone, message: '17', content: b },
      };
    };
    rewritten(d, 0, swap);
    const base = { kind: 'utility', chat: GROUP };
    const at = new Date(T0).toISOString();
    const quaderno = {
      ...base,
      was: `${GROUP}/16`,
      name: 'un quaderno x',
      message: '17',
      at: new Date(T0 + 1000).toISOString(),
      content: {
        chat: GROUP,
        message: '9',
        media: null,
        kind: 'script',
        file: script,
        output: ran('uno'),
        outputs: [{ message: '13', text: ran('due') }],
      },
    };
    const bottone = {
      ...base,
      was: `${GROUP}/17`,
      name: 'un bottone x',
      message: '16',
      at,
      content: {
        chat: GROUP,
        message: '14',
        media: null,
        kind: 'text',
        text: 'Fa clic, e basta.',
      },
    };
    const other = { ...base, was: `${GROUP}/99`, name: 'un sasso', message: '98', at };
    const seed = { creations: [], corrections: [quaderno, bottone, other] };
    const put = () =>
      fs.writeFileSync(path.join(docs(d), 'creations-seed.json'), JSON.stringify(seed));
    put();
    const files = [{ chat: GROUP, message: '9', file: { data: DATA, ...script } }];
    const back = await bootState(d, { at: T0 + 60 * MIN, photos: true, files });
    await back.fetched();
    right(back, 0, 'x');
    expect(held(back, 'un quaderno x')).toMatchObject({
      at: quaderno.at,
      saved: { state: 'kept' },
    });
    expect(back.read('creations', { kind: 'utility' })).toHaveLength(2);
    expect(back.of('loregame-state.corrected')).toHaveLength(1);
    expect(back.printed.some((l) => l.includes('un sasso: not made'))).toBe(true);
    await back.core.stop();
    expect(fs.existsSync(path.join(docs(d), 'creations-seed.json'))).toBe(false);
    // The same seed again changes nothing.
    put();
    const again = await bootState(d, { at: T0 + 90 * MIN, photos: true, files });
    await again.fetched();
    right(again, 0, 'x');
    expect(again.of('loregame-state.corrected')).toEqual([]);
    await again.core.stop();
    // Rebuilt from its log, which tells them wrong: right again, by the fact in it.
    const history = {
      format: 1,
      version: '0.86.1',
      made: at,
      since: null,
      chats: {},
      events: [],
    };
    fs.writeFileSync(path.join(docs(d), 'history.json'), JSON.stringify(history));
    const rebuilt = await bootState(d, { at: T0 + 120 * MIN, photos: true, files });
    await rebuilt.fetched();
    expect(rebuilt.printed.some((l) => l.includes('the state rebuilt from it'))).toBe(true);
    right(rebuilt, 0, 'x');
    expect(held(rebuilt, 'un quaderno x').saved).toMatchObject({ state: 'kept' });
    await rebuilt.core.stop();
  });
});
