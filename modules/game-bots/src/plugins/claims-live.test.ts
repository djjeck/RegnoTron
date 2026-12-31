/**
 * Whose a creation is when the bot words its messages as no template reads (docs/game-bots.md
 * §5.13), and those the bot words anew that are read: end to end, through the parser and the state,
 * with several players' flows at once; and the creations kept without an author recovered from the
 * log (§6.4). Invented players and items.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOLD_MS } from '#src/answer-watch.ts';
import { RISK_WAIT_MS } from '#src/at-risk.ts';
import { bootState, GROUP, MIN, T0 } from '#test/state-run.ts';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-live-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

type Run = Awaited<ReturnType<typeof bootState>>;
const BOT = 'LoreGameBot';
const MADE = 'La tua idea si materializza... hai generato ';
const ASK_ITEM = "Inserisci il nome dell'oggetto.";
const ASK_STORY = 'Inserisci il testo della storia.';
const QUESTION = 'Procediamo?';
const by = (username: string) => ({ player: { username }, owner: false });
const docsOf = (d: string): string => path.join(d, 'data', 'instances', 'loregame-state');

/** `player` begins `command`, is asked `ask` and types `typed`: their command's id. */
const begins = async (
  run: Run,
  player: string,
  command: string,
  ask: string,
  ...typed: string[]
): Promise<string> => {
  const asked = await run.group(player, command);
  await run.group(BOT, ask, { replyTo: asked });
  for (const text of typed) await run.group(player, text);
  return asked;
};
/** Bob or another makes an item up to the bot's `question`, replying to their command. */
const item = async (run: Run, player: string, name: string, question: string): Promise<string> => {
  const asked = await begins(run, player, '/generaoggetto', ASK_ITEM, name);
  return run.group(BOT, question, { replyTo: asked });
};
const story = async (run: Run, player: string, question: string): Promise<string> => {
  const asked = await begins(run, player, '/generastoria', ASK_STORY, 'Piove da tre giorni.');
  return run.group(BOT, question, { replyTo: asked });
};
const generated = (run: Run) => run.of('loregame.generated');
/** The outcome `text`, given its moment to wait. */
const outcome = async (run: Run, text: string): Promise<void> => {
  await run.group(BOT, text);
  run.clock.advance(HOLD_MS);
  await run.settle();
};
const boot = (name: string, at = T0) => bootState(path.join(dir, name), { group: true, at });

describe('the messages worded anew', () => {
  const asks = (name: string, space: string): string =>
    `Stai per generare l'oggetto ${name} per la stagione Casa Prova 🏢 [B6].${space}Sei sicuro?`;

  it('a confirmation: its author kept, three at once, in both forms', async () => {
    const run = await boot('forms');
    await item(run, 'bob', 'la torta rossa', asks('la torta rossa', '\n\n'));
    await item(run, 'carol', 'la torta', asks('la torta', '\n\n'));
    await item(run, 'dave', 'la torta blu', asks('la torta blu', ' '));
    await run.group(BOT, `${MADE}la torta [B6]!`);
    await run.group(BOT, `${MADE}la torta blu [B6]!`);
    await run.group(BOT, `${MADE}la torta rossa [B6]!`);
    expect(generated(run)).toMatchObject([
      { name: 'la torta', ...by('carol') },
      { name: 'la torta blu', ...by('dave') },
      { name: 'la torta rossa', ...by('bob') },
    ]);
    expect(run.of('loregame.flowRefused')).toEqual([]);
    expect(run.read('creation', { kind: 'item', name: 'la torta rossa' })).toMatchObject({
      author: { player: { username: 'bob' } },
    });
    await run.core.stop();
  });

  it('a confirmation in private is the owner’s', async () => {
    const run = await boot('private');
    const asked = await run.owner('/generaoggetto');
    await run.bot(ASK_ITEM, { replyTo: asked });
    await run.owner('la torta rossa');
    await run.bot(asks('la torta rossa', '\n\n'), { replyTo: asked });
    await run.bot(`${MADE}la torta rossa [B6]!`);
    expect(generated(run)).toMatchObject([{ name: 'la torta rossa', owner: true }]);
    await run.core.stop();
  });

  it('a recipe’s: its picker under what a name typed did, a text after its cost', async () => {
    const run = await boot('recipe');
    const picker =
      'Seleziona ingredienti per la ricetta\nUsa i bottoni o scrivi il nome di un oggetto per selezionarlo.\nFiltro attivo: Nessuno\nSelezionati: 1/7 (minimo 3)\n\nIngredienti selezionati (per tier):\n▫️ una rapa [M10] [usabile]\n\nPagina 1/21';
    const asked = await run.group('bob', '/generaricetta');
    await run.group(BOT, picker);
    // Another's waits for its first picker: the one shown again is not theirs.
    await run.group('bob', 'una rapa');
    await run.group('carol', '/generaricetta');
    await run.group(BOT, `Aggiunto una rapa [M10] [usabile] (2/7).\n\n${picker}`);
    expect(run.of('loregame.flow')).toMatchObject([{ ...by('bob'), open: true, flow: 'recipe' }]);
    expect(run.of('loregame.ingredients')).not.toEqual([]);
    const preview = [
      '/ricetta La torta',
      '@bob, prendi in mano:\n- una rapa [M10] [usabile] x1\n- un sasso [B1] x1\n- un ramo [B1] x1',
      'e impasti.',
      'Ottieni: 1x un libro prova 📕 [L1]!',
      'Costo: 100₭',
      "⚠️ Questo oggetto diventerà un requisito d'accesso per la stagione Casa Prova 🎈 [M11]!",
    ].join('\n\n');
    const confirmation = await run.group(BOT, preview, { replyTo: asked });
    await run.group(
      BOT,
      'La tua idea si materializza... hai creato la ricetta La torta! Hai consumato 100₭.'
    );
    expect(generated(run)).toMatchObject([
      {
        kind: 'recipe',
        name: 'La torta',
        ...by('bob'),
        code: 'L1',
        confirmation,
        text: 'e impasti.',
      },
    ]);
    expect(run.read('creation', { kind: 'recipe', name: 'La torta' })).toMatchObject({
      gives: 'un libro prova 📕',
    });
    expect(run.of('loregame.flowRefused')).toEqual([]);
    await run.core.stop();
  });
});

describe('an outcome whose confirmation no template reads', () => {
  it('is its player’s by the name they typed, several at once, whoever is first', async () => {
    const run = await boot('typed');
    const a = await item(run, 'bob', 'la torta rossa', QUESTION);
    await item(run, 'carol', 'la torta', 'Vuoi fare la torta?');
    await item(run, 'dave', 'una pigna', "Stai per generare l'oggetto una pigna. Sei sicuro?");
    await begins(run, 'erin', '/generaoggetto', ASK_ITEM, 'un sasso');
    await run.group(BOT, `${MADE}la torta rossa [B6]!`);
    // Its confirmation told for sure: at once, with no wait.
    expect(generated(run)).toMatchObject([{ ...by('bob'), confirmation: a }]);
    await outcome(run, `${MADE}la torta [B6]!`);
    await outcome(run, `${MADE}una pigna [B6]!`);
    // Never confirmed, as far as heard.
    await outcome(run, `${MADE}un sasso [B6]!`);
    expect(generated(run)).toMatchObject([
      by('bob'),
      by('carol'),
      by('dave'),
      { ...by('erin'), confirmation: null },
    ]);
    expect(run.of('loregame.flowRefused')).toMatchObject([
      { ...by('bob'), flow: 'item', step: 'unread', text: QUESTION },
      { ...by('carol'), step: 'unread' },
    ]);
    // Each told once: their flows are over.
    await outcome(run, `${MADE}la torta rossa [B6]!`);
    expect(generated(run)[4]).toMatchObject({ player: null });
    await run.core.stop();
  });

  it('is their name and emoji’s, a guardian’s; a recipe’s too; in private, the owner’s', async () => {
    const run = await boot('kinds');
    const g = await begins(
      run,
      'bob',
      '/generaguardiano',
      'Inserisci il nome del guardiano senza emoji.',
      'Gino'
    );
    await run.group(BOT, "Inserisci l'emoji del guardiano.", { replyTo: g });
    await run.group('bob', '🐸');
    await run.group(BOT, QUESTION, { replyTo: g });
    await outcome(run, `${MADE}il guardiano Gino 🐸 [L3]!`);
    const r = await begins(
      run,
      'carol',
      '/generaricetta',
      'Inserisci il nome della ricetta.',
      'La torta'
    );
    await run.group(BOT, QUESTION, { replyTo: r });
    await outcome(
      run,
      'La tua idea si materializza... hai creato la ricetta La torta! Hai consumato 100₭.'
    );
    const s = await run.owner('/generastoria');
    await run.bot(QUESTION, { replyTo: s });
    await run.bot(`${MADE}una nuova storia [B1]!`);
    run.clock.advance(HOLD_MS);
    expect(generated(run)).toMatchObject([
      { kind: 'guardian', ...by('bob') },
      { kind: 'recipe', ...by('carol'), cost: 100 },
      { kind: 'story', owner: true },
    ]);
    await run.core.stop();
  });

  it('is of the only one it could be, a story naming nothing', async () => {
    const run = await boot('only');
    await story(run, 'bob', QUESTION);
    // Another who has only just begun, and one making something else.
    await begins(run, 'carol', '/generastoria', ASK_STORY);
    await item(run, 'dave', 'una pigna', QUESTION);
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    expect(generated(run)).toMatchObject([{ kind: 'story', ...by('bob') }]);
    await run.core.stop();
  });

  it('is of no one where two could be its author, until a button tells', async () => {
    const run = await boot('two');
    const time = run.clock.now();
    const b = await story(run, 'bob', QUESTION);
    const c = await story(
      run,
      'carol',
      'Stai per generare una nuova storia che recita: "Piove.". Sei sicuro?'
    );
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    expect(generated(run)).toMatchObject([{ player: null, text: null }]);
    // Each pressed in turn: the confirmation read, then the one not read.
    await run.edit(c, 'Stai per generare una nuova storia che recita: "Piove.". Sei sicuro?', {
      time,
    });
    await outcome(run, `${MADE}una nuova storia [B2]!`);
    await story(run, 'dave', QUESTION);
    await run.edit(b, QUESTION, { time });
    await outcome(run, `${MADE}una nuova storia [B3]!`);
    expect(generated(run).slice(1)).toMatchObject([
      { ...by('carol'), text: 'Piove.' },
      { ...by('bob'), text: null, confirmation: b },
    ]);
    // Two who typed one name.
    await item(run, 'erin', 'un sasso', QUESTION);
    await item(run, 'frank', 'un sasso', QUESTION);
    await outcome(run, `${MADE}un sasso [B1]!`);
    expect(generated(run)[3]).toMatchObject({ player: null });
    await run.core.stop();
  });

  it('is never a flow’s that is over: cancelled, refused, left, too old, or of another name', async () => {
    const run = await boot('stale');
    const stories = async (n: number) => {
      await outcome(run, `${MADE}una nuova storia [B1]!`);
      expect(generated(run)).toHaveLength(n);
      expect(generated(run)[n - 1]).toMatchObject({ player: null });
    };
    await story(run, 'bob', QUESTION);
    await run.group(BOT, 'Operazione annullata.');
    await stories(1);
    await story(run, 'bob', QUESTION);
    await run.group(BOT, 'Non puoi generare storie in questa stagione!');
    await stories(2);
    // Two flows: the cancel names no one, their command does.
    await story(run, 'bob', QUESTION);
    await item(run, 'carol', 'una pigna', QUESTION);
    await run.group('bob', '/annulla');
    await run.group(BOT, 'Operazione annullata.');
    await stories(3);
    await story(run, 'dave', QUESTION);
    run.clock.advance(16 * MIN);
    await stories(4);
    // They began something else since.
    await story(run, 'erin', QUESTION);
    await item(run, 'erin', 'un ramo', QUESTION);
    await stories(5);
    await outcome(run, `${MADE}un fiore [B1]!`);
    expect(generated(run)[5]).toMatchObject({ player: null });
    await outcome(run, `${MADE}un ramo [B1]!`);
    expect(generated(run)[6]).toMatchObject(by('erin'));
    await run.core.stop();
  });

  it('is its player’s after a restart, and with commands of theirs answered meanwhile', async () => {
    const run = await boot('restart');
    await item(run, 'bob', 'la torta rossa', QUESTION);
    await item(run, 'carol', 'la torta blu', QUESTION);
    await run.core.stop();
    const back = await boot('restart', T0 + 5 * MIN);
    const other = await back.group('bob', '/ricetta zuppa');
    await back.group(BOT, 'Ricetta non trovata!', { replyTo: other });
    await outcome(back, `${MADE}la torta rossa [B6]!`);
    await outcome(back, `${MADE}la torta blu [B6]!`);
    expect(generated(back)).toMatchObject([by('bob'), by('carol')]);
    await back.core.stop();
  });

  it('is its player’s though the unread answer replies to nothing, or to what they typed', async () => {
    const run = await boot('nothing');
    await begins(run, 'bob', '/generastoria', ASK_STORY, 'Piove.');
    await run.group(BOT, QUESTION);
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    await begins(run, 'carol', '/generastoria', ASK_STORY);
    const typed = await run.group('carol', 'Nevica.');
    await run.group(BOT, QUESTION, { replyTo: typed });
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    // A ban, a format read, is no confirmation.
    expect(generated(run)).toMatchObject([by('bob'), by('carol')]);
    expect(run.of('loregame-state.refused')).toEqual([]);
    await run.core.stop();
  });

  it('is its player’s though the unread answer comes after it, by a moment', async () => {
    const run = await boot('late');
    const asked = await begins(run, 'bob', '/generastoria', ASK_STORY, 'Piove.');
    const hear = (id: number, text: string, replyTo?: string) =>
      run.account.hear({
        chat: GROUP,
        id: String(Number(asked) + id),
        senderUsername: BOT,
        text,
        time: run.clock.now(),
        ...(replyTo === undefined ? {} : { replyTo }),
      });
    hear(11, `${MADE}una nuova storia [B1]!`);
    hear(10, QUESTION, asked);
    await run.settle();
    run.clock.advance(HOLD_MS);
    expect(generated(run)).toMatchObject([by('bob')]);
    await run.core.stop();
  });

  it('keeps its flow through `Non possiedi l’oggetto!`, another command’s answer too', async () => {
    const run = await boot('item');
    await story(run, 'bob', QUESTION);
    await run.group(BOT, "Non possiedi l'oggetto!");
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    expect(generated(run)).toMatchObject([by('bob')]);
    await run.core.stop();
  });
});

describe('the creations kept without an author', () => {
  const ASKS = "Stai per generare l'oggetto la torta rossa.\n\nSei sicuro?";
  const PREVIEW =
    "/ricetta La torta\n\n@bob, prendi in mano:\n- una rapa [B1] x1\n\ne impasti.\n\nOttieni: 1x un libro prova 📕 [L1]!\n\nCosto: 100₭\n\n⚠️ Questo oggetto diventerà un requisito d'accesso per la stagione Casa Prova 🎈 [M11]!";
  /** What an earlier version kept: outcomes of no one, their confirmations unread in the log. */
  const kept = async (d: string, unread: object[]) => {
    const run = await boot(d);
    await outcome(run, `${MADE}la torta rossa [B6]!`);
    await outcome(
      run,
      'La tua idea si materializza... hai creato la ricetta La torta! Hai consumato 100₭.'
    );
    await outcome(run, `${MADE}una pigna [B6]!`);
    const [cake, recipe] = generated(run).map((e) => Number(e['answer']));
    for (const u of unread as { id: number; of: 'cake' | 'recipe'; t?: number }[]) {
      const { id, of, t = T0 - 30_000, ...e } = u;
      run.log.write({
        t,
        type: 'loregame.flowRefused',
        chat: GROUP,
        owner: false,
        flow: 'item',
        step: 'unread',
        reason: 'other',
        command: true,
        cost: null,
        message: String(((of === 'cake' ? cake : recipe) as number) + id),
        ...e,
      } as Parameters<Run['log']['write']>[0]);
    }
    await run.core.stop();
  };
  const made = (run: Run, kind: string, name: string) => run.read('creation', { kind, name });

  it('are given the one their confirmation, now read, was of; a recipe what its preview tells', async () => {
    await kept('recovered', [
      { of: 'cake', id: -1, player: { username: 'bob' }, text: ASKS },
      { of: 'cake', id: -2, player: { username: 'carol' }, text: ASKS.replace('rossa', 'blu') },
      { of: 'recipe', id: -1, player: { username: 'bob' }, text: PREVIEW },
    ]);
    const back = await boot('recovered', T0 + 60 * MIN);
    expect(made(back, 'item', 'la torta rossa')).toMatchObject({
      author: { player: { username: 'bob' }, via: 'seen' },
      history: [],
    });
    expect(made(back, 'recipe', 'La torta')).toMatchObject({
      author: { player: { username: 'bob' } },
      gives: 'un libro prova 📕',
      code: 'L1',
      text: 'e impasti.',
    });
    expect(back.read('recipe', { name: 'La torta' })).toMatchObject({
      level: 1,
      ingredients: [{ item: 'una rapa' }],
    });
    expect(made(back, 'item', 'una pigna')).toMatchObject({ author: { player: null } });
    for (const type of ['created', 'creationAmended', 'itemsCatalogued'])
      expect(back.of(`loregame-state.${type}`)).toEqual([]);
    const read = (r: Run) => r.printed.filter((l) => l.includes('without an author')).length;
    expect(read(back)).toBe(1);
    await back.core.stop();
    // What was not found is not looked for again, until another is kept without one.
    expect(
      JSON.parse(
        fs.readFileSync(
          path.join(docsOf(path.join(dir, 'recovered')), 'authors-sought.json'),
          'utf8'
        )
      ).ids
    ).toHaveLength(1);
    const again = await boot('recovered', T0 + 61 * MIN);
    expect(read(again)).toBe(0);
    await again.core.stop();
  });

  it('stay of no one where two could be it, or it is too early, late, or another chat’s', async () => {
    const bob = { of: 'cake', id: -1, player: { username: 'bob' }, text: ASKS };
    for (const [i, unread] of [
      [bob, { ...bob, id: -2, player: { username: 'carol' } }],
      [{ ...bob, t: T0 - 3 * MIN }],
      [{ ...bob, id: 1 }],
      [{ ...bob, chat: '-1002' }],
      [{ ...bob, player: null, among: [by('bob'), by('carol')] }],
      [{ ...bob, step: 'refusal' }],
    ].entries()) {
      await kept(`none-${String(i)}`, unread);
      const back = await boot(`none-${String(i)}`, T0 + 60 * MIN);
      expect(made(back, 'item', 'la torta rossa')).toMatchObject({ author: { player: null } });
      await back.core.stop();
    }
  });

  it('keep an author amended since', async () => {
    await kept('amended', [{ of: 'cake', id: -1, player: { username: 'bob' }, text: ASKS }]);
    const d = path.join(docsOf(path.join(dir, 'amended')), 'state.json');
    const doc = JSON.parse(fs.readFileSync(d, 'utf8'));
    for (const c of Object.values(doc.state.creations) as { author: object }[])
      c.author = { player: { username: 'dave' }, via: 'amended' };
    fs.writeFileSync(d, JSON.stringify(doc));
    const back = await boot('amended', T0 + 60 * MIN);
    expect(made(back, 'item', 'la torta rossa')).toMatchObject({
      author: { player: { username: 'dave' }, via: 'amended' },
    });
    await back.core.stop();
  });
});

describe('a creation at risk', () => {
  /** What the owner was told of one. */
  const notices = (run: Run): string[] =>
    run
      .of('core.notice')
      .filter((n) => n['kind'] === 'told' && n['node'] === 'loregame-state')
      .map((n) => String(n['text']));
  const wait = async (run: Run): Promise<void> => {
    run.clock.advance(RISK_WAIT_MS);
    await run.settle();
  };

  it('is told once where no author is known, none where one is', async () => {
    const run = await boot('risk');
    await item(run, 'bob', 'una pigna', "Stai per generare l'oggetto una pigna. Sei sicuro?");
    await outcome(run, `${MADE}una pigna [B1]!`);
    expect(notices(run)).toEqual([]);
    await outcome(run, `${MADE}un sasso [B1]!`);
    await outcome(
      run,
      'La tua idea si materializza... hai creato la ricetta La torta! Hai consumato 100₭.'
    );
    expect(notices(run)).toMatchObject([
      expect.stringMatching(/the item “un sasso”, made in -1001 at .*amendCreation/u),
      expect.stringMatching(/the recipe “La torta”/u),
    ]);
    await run.core.stop();
    const back = await boot('risk', T0 + 60 * MIN);
    expect(notices(back)).toEqual([]);
    await back.core.stop();
  });

  it('is told with the answer not read, never its player’s words, in one notice', async () => {
    const run = await boot('risk-both');
    const asks = 'Raccontiamo "Piove da tre giorni." a tutti?';
    await story(run, 'bob', asks);
    await story(run, 'carol', asks);
    expect(notices(run)).toEqual([]);
    await outcome(run, `${MADE}una nuova storia [B1]!`);
    expect(notices(run)).toHaveLength(1);
    expect(notices(run)[0]).toContain('No author is known for a story');
    expect(notices(run)[0]).toContain('Raccontiamo “…” a tutti?');
    await wait(run);
    expect(notices(run)).toHaveLength(1);
    await run.core.stop();
  });

  it('an answer not read is told once, across a restart, its creation attributed or none', async () => {
    const run = await boot('risk-unread');
    await item(run, 'bob', 'la torta', 'Vuoi la torta?');
    await outcome(run, `${MADE}la torta [B1]!`);
    expect(generated(run)).toMatchObject([by('bob')]);
    expect(notices(run)).toEqual([expect.stringContaining('“Vuoi …?”')]);
    await item(run, 'carol', 'un ramo', 'Oggi non mi va!');
    await run.core.stop();
    // Its wait goes on.
    const back = await boot('risk-unread', T0 + 5 * MIN);
    await item(back, 'dave', 'un sasso', 'Vuoi un sasso?');
    expect(notices(back)).toEqual([]);
    await wait(back);
    expect(notices(back)).toEqual([expect.stringContaining('“Oggi non mi va!”')]);
    await item(back, 'erin', 'un ramo', 'Oggi non mi va!');
    await wait(back);
    expect(notices(back)).toHaveLength(1);
    await back.core.stop();
  });

  it('is told of no history, no ordinary refusal, nor what may be another matter', async () => {
    const run = await boot('risk-none');
    const old = (id: string, senderUsername: string, text: string, replyTo?: string) =>
      run.account.hear({
        chat: GROUP,
        id,
        senderUsername,
        text,
        time: T0 - MIN,
        playback: true,
        ...(replyTo === undefined ? {} : { replyTo }),
      });
    old('1', 'bob', '/generaoggetto');
    old('2', BOT, QUESTION, '1');
    old('3', BOT, `${MADE}la torta [B1]!`);
    old('4', BOT, `${MADE}un sasso [B1]!`);
    await run.settle();
    expect(run.read('creations')).toHaveLength(2);
    for (const refusal of [
      "L'oggetto esiste già!",
      'Devi avere almeno 50 ₭!',
      "Non possiedi l'oggetto!",
      'Stai calmo maschio...',
      "La lunghezza del nome dev'essere superiore a 3 caratteri e inferiore a 40! Riprova.",
      "Manda il nome dell'oggetto!",
      'Accumulo non ancora sufficiente!\n\nIl tuo accumulo: 3/20',
    ]) {
      const asked = await run.group('carol', '/generaoggetto');
      await run.group(BOT, refusal, { replyTo: asked });
      await begins(run, 'carol', '/generaoggetto', ASK_ITEM, 'un ramo');
      await run.group(BOT, refusal);
    }
    // Replying to nothing: it may be no answer in a flow.
    await begins(run, 'dave', '/generastoria', ASK_STORY, 'Piove.');
    await run.group(BOT, 'Un testo di un oggetto usato');
    await wait(run);
    expect(notices(run)).toEqual([]);
    await run.core.stop();
  });
});
