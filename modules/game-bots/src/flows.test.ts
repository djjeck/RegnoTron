import { describe, expect, it } from 'vitest';
import { type Heard } from '#src/bans.ts';
import { type Flow, FLOW_ACTIVE_MS, type FlowHeard, FlowWatch, JUST_WROTE_MS } from './flows.ts';

// Invented players, items and places; the bot's own words are the game's (#27).
const DM = '@LoreGameBot';
const GROUP = '-1001';
const T0 = Date.parse('2026-12-04T12:00:00Z');
const PROMPT = "Inserisci il nome dell'oggetto.";
const PICKER = 'Seleziona una stagione.\nAttualmente selezionata: Il Bosco Inventato ⛅️ [B1].';
const CONFIRM = (item: string) =>
  `Stai per generare l'oggetto ${item} per la stagione Il Bosco Inventato ⛅️ [B1]. Sei sicuro?`;
const MADE = (item: string) =>
  `La tua idea si materializza... hai generato ${item} [B1]!\n\nHai ottenuto 10₭!`;
const INGREDIENTS =
  'Seleziona ingredienti per la ricetta\nSelezionati: 0/7 (minimo 3)\n\nPagina 1/4';
const BUTTONS = 'Usa i bottoni qui sopra per selezionare gli ingredienti.';

/** A chat of the account's: players' messages and the bot's, each a second after the last. */
function chat(kept?: ReturnType<FlowWatch['kept']>, self: string | undefined = 'alice') {
  const watch = new FlowWatch('LoreGameBot', kept);
  let n = 0;
  let t = T0;
  const hear = (m: Omit<Heard, 'id' | 'time'>): [string, FlowHeard] => {
    t += 1000;
    const id = String(++n);
    return [id, watch.hear({ ...m, id, time: t }, self)];
  };
  return {
    watch,
    later: (ms: number) => (t += ms),
    /** The owner's message, in private unless in `chat`. */
    owner: (text: string, where = DM) =>
      hear({ chat: where, senderUsername: 'alice', own: true, text })[0],
    /** Another player's, in the group. */
    player: (who: string, text: string) => hear({ chat: GROUP, senderUsername: who, text })[0],
    /** The bot's, replying to `replyTo` if given. */
    bot: (text: string, where = DM, replyTo?: string) =>
      hear({
        chat: where,
        senderUsername: 'LoreGameBot',
        text,
        ...(replyTo === undefined ? {} : { replyTo }),
      })[1],
  };
}

describe('a player’s generator flow (#27)', () => {
  it('opens at a prompt answering their /genera…, moves with each step, closes at the confirmation', () => {
    const c = chat();
    const cmd = c.owner('/generaoggetto');
    expect(c.bot(PROMPT, DM, cmd)).toMatchObject({
      of: { player: 'alice', owner: true, flow: 'item', how: 'reply' },
      toCommand: 'item',
      news: { open: true, flow: 'item', step: 'prompt', player: 'alice', owner: true },
      changed: true,
    });
    c.owner('una pigna');
    // Every step replies to the command; the picker's edits are none of the flow's.
    expect(c.bot(`${PICKER}\nPagina 1/3`, DM, cmd)).not.toHaveProperty('news');
    expect(c.watch.flowOf()).toMatchObject({ open: true, step: 'picker', chat: DM });
    expect(c.bot(CONFIRM('una pigna'), DM, cmd)).toMatchObject({
      news: { open: false, flow: 'item', step: 'confirmation' },
    });
    // The outcome replies to nothing: the flow confirmed, already closed.
    expect(c.bot(MADE('una pigna'))).toMatchObject({ of: { owner: true, flow: 'item' } });
    expect(c.bot(MADE('una pigna'))).not.toHaveProperty('of');
    expect(c.watch.flowOf()).toMatchObject({ open: false, step: 'ended' });
  });

  it('closes on a cancel, an ending refusal, an outcome, or an answer to a command that is no step', () => {
    const c = chat();
    // A retry keeps it open; its cancel, replying to nothing, closes it.
    let cmd = c.owner('/generablueprint');
    c.bot("Inserisci il nome dell'equipaggiamento assemblato da duplicare.", DM, cmd);
    c.owner('una spada');
    c.bot('Non hai nessun oggetto con questo nome nel tuo inventario. Riprova.', DM, cmd);
    expect(c.bot('Operazione annullata.')).toMatchObject({
      news: { open: false, flow: 'blueprint', step: 'cancel' },
    });
    // A refusal before any prompt opens nothing.
    cmd = c.owner('/generastagione');
    expect(c.bot('Puoi generare una nuova stagione solo da [B5]!', DM, cmd)).toMatchObject({
      of: { flow: 'season' },
    });
    expect(c.watch.flowOf()).toMatchObject({ open: false });
    // An ending refusal after a step.
    cmd = c.owner('/generaequipaggiamento');
    c.bot("Inserisci il nome dell'equipaggiamento.", DM, cmd);
    expect(c.bot('Devi avere almeno 50 ₭!')).toMatchObject({
      news: { open: false, flow: 'equipment', step: 'refusal' },
    });
    // An outcome, its confirmation missed.
    cmd = c.owner('/generaguardiano');
    c.bot('Inserisci il nome del guardiano senza emoji.', DM, cmd);
    expect(
      c.bot(`La tua idea si materializza... hai generato il guardiano Gino 🐸 [L3]!`)
    ).toMatchObject({ news: { open: false, flow: 'guardian', step: 'outcome' } });
    // Any command of theirs answered as a command: they are free.
    cmd = c.owner('/generaoggetto');
    c.bot(PROMPT, DM, cmd);
    const lore = c.owner('/lore');
    expect(c.bot('Hai ottenuto un sasso [B1]!', DM, lore)).toMatchObject({
      answered: { player: 'alice', owner: true },
      news: { open: false, flow: 'item', step: null },
    });
    // Closed, a refusal replying to nothing in private is no step of theirs; another's answer
    // to a command, closed already, says nothing new.
    expect(c.bot("L'oggetto esiste già!")).toEqual({
      step: expect.objectContaining({ step: 'refusal' }),
    });
    expect(c.bot('Hai ottenuto un sasso [B1]!', DM, c.owner('/lore'))).not.toHaveProperty('news');
  });

  it('reopens when the bot answers a message of theirs with a retry, in any chat: a stuck picker', () => {
    const c = chat();
    const cmd = c.owner('/generaricetta');
    // The recipe's picker replies to nothing: the owner's, whose /generaricetta waits.
    expect(c.bot(INGREDIENTS)).toMatchObject({
      news: { open: true, flow: 'recipe', step: 'picker' },
    });
    expect(c.watch.flowOf()).toMatchObject({ command: `${DM}\n${cmd}` });
    expect(c.bot('Operazione annullata.')).toMatchObject({ news: { open: false } });
    // The picker stuck: their message in the group answered with its refusal, replying to nothing.
    c.owner('ciao', GROUP);
    expect(c.bot(BUTTONS, GROUP)).toMatchObject({
      of: { player: 'alice', owner: true, how: 'writer' },
      news: { open: true, flow: 'recipe', step: 'retry' },
    });
    // A retry replying to their message, open already: no news.
    const again = c.owner('ancora', GROUP);
    expect(c.bot(BUTTONS, GROUP, again)).not.toHaveProperty('news');
    // Their command answered as one, in the group: closed.
    const info = c.owner('/info', GROUP);
    expect(c.bot('👤 alice\nLivello 3', GROUP, info)).toMatchObject({
      news: { open: false, step: null },
    });
    // A retry replying to a message of theirs, closed: reopened, its flow the one they had.
    const text = c.owner('ciao', GROUP);
    expect(
      c.bot(
        "La lunghezza del nome dev'essere superiore a 3 caratteri e inferiore a 40! Riprova.",
        GROUP,
        text
      )
    ).toMatchObject({
      news: { open: true, flow: 'recipe', step: 'retry' },
    });
  });

  it('starts a fresh flow when the player asks again and the bot answers the new command', () => {
    const c = chat();
    const first = c.owner('/generaoggetto');
    c.bot(PROMPT, DM, first);
    const second = c.owner('/generastoria');
    expect(c.bot('Inserisci il testo della storia.', DM, second)).toMatchObject({
      news: { open: true, flow: 'story', step: 'prompt' },
    });
    // The open flow's next step, replying to its own command: the new one was its input, no news.
    c.owner('/generaguardiano');
    expect(
      c.bot("Vuoi aggiungere un'immagine alla storia? Manda una foto (max 3MB).", DM, second)
    ).not.toHaveProperty('news');
    expect(c.watch.flowOf()).toMatchObject({ open: true, flow: 'story', step: 'prompt' });
  });

  it('changes no flow on the flood guard, which never read the command', () => {
    const c = chat();
    const cmd = c.owner('/generaoggetto');
    c.bot(PROMPT, DM, cmd);
    const again = c.owner('/generaoggetto');
    expect(c.bot('Stai calmo maschio...', DM, again)).toEqual({
      step: expect.objectContaining({ step: 'refusal' }),
      toCommand: 'item',
      of: { player: 'alice', owner: true, flow: 'item', how: 'reply' },
      refused: {
        reason: 'flood',
        step: 'refusal',
        text: 'Stai calmo maschio...',
        command: true,
        cost: null,
      },
    });
    expect(c.bot('Stai calmo maschio...', DM, c.owner('/lore'))).toEqual({
      step: expect.objectContaining({ step: 'refusal' }),
    });
    expect(c.watch.flowOf()).toMatchObject({ open: true });
  });

  it('tells a refusal several could be of, each named', () => {
    const c = chat();
    for (const p of ['bob', 'carol']) {
      const cmd = c.player(p, '/generaoggetto');
      c.bot("Stai per generare l'oggetto una pigna. Sei sicuro?", GROUP, cmd);
    }
    expect(c.bot("L'oggetto esiste già!", GROUP)).toMatchObject({
      ambiguous: 2,
      among: [
        { player: 'bob', owner: false },
        { player: 'carol', owner: false },
      ],
      refused: { reason: 'exists', text: "L'oggetto esiste già!" },
    });
  });

  it('gives a message replying to nothing in the group to the flow it can continue, or counts it ambiguous', () => {
    const c = chat();
    // Each recipe picker to the player whose /generaricetta waits there.
    c.player('bob', '/generaricetta');
    expect(c.bot(INGREDIENTS, GROUP)).toMatchObject({
      of: { player: 'bob', how: 'order' },
      news: { open: true },
    });
    c.player('carol', '/generaricetta@LoreGameBot');
    expect(c.bot(INGREDIENTS, GROUP)).toMatchObject({
      of: { player: 'carol' },
      news: { open: true },
    });
    // A page of a picker open there, no command waiting: two flows at it, ambiguous.
    expect(c.bot(INGREDIENTS, GROUP)).toEqual({ step: expect.anything(), ambiguous: 2 });
    // A retry to the player who just wrote, theirs open.
    c.later(JUST_WROTE_MS);
    c.player('bob', 'ciao');
    expect(c.bot(BUTTONS, GROUP)).toMatchObject({ of: { player: 'bob', how: 'writer' } });
    c.player('carol', 'ciao');
    expect(c.bot(BUTTONS, GROUP)).toMatchObject({ ambiguous: 2 });
    // A cancel, two flows open there: ambiguous, neither closed.
    expect(c.bot('Operazione annullata.', GROUP)).toMatchObject({ ambiguous: 2 });
    expect(c.watch.flowOf('bob')?.open).toBe(true);
    // Two picker refusals waiting: the writer's, though they had no flow (reopened, none known).
    c.later(JUST_WROTE_MS + 1);
    c.player('dave', 'buongiorno');
    expect(c.bot('Usa i bottoni qui sopra per selezionare la stagione.', GROUP)).toMatchObject({
      of: { player: 'dave' },
      news: { open: true, flow: null, step: 'retry', player: 'dave', owner: false },
    });
    // No one wrote just before: no one's.
    c.later(JUST_WROTE_MS + 1);
    expect(c.bot(BUTTONS, GROUP)).not.toHaveProperty('of');
    // Two who wrote, neither in a flow it fits: ambiguous.
    c.player('erin', 'uno');
    c.player('frank', 'due');
    expect(c.bot("Manda un'immagine valida!", GROUP)).toMatchObject({ ambiguous: 2 });
  });

  it('tells two confirmed flows’ outcomes apart by their confirmation’s name', () => {
    const c = chat();
    const bob = c.player('bob', '/generaoggetto');
    c.bot(PROMPT, GROUP, bob);
    c.bot(CONFIRM('una pigna'), GROUP, bob);
    const carol = c.player('carol', '/generaoggetto');
    c.bot(PROMPT, GROUP, carol);
    c.bot(CONFIRM('un sasso'), GROUP, carol);
    expect(c.bot(MADE('un sasso'), GROUP)).toMatchObject({ of: { player: 'carol', how: 'name' } });
    // One left confirmed: the next is its own.
    expect(c.bot(MADE('una pigna'), GROUP)).toMatchObject({ of: { player: 'bob', how: 'order' } });
    // Two confirmations naming nothing that tells: ambiguous.
    for (const who of ['bob', 'carol']) {
      const cmd = c.player(who, '/generautilizzo');
      c.bot("Inserisci il nome dell'oggetto che vuoi rendere usabile.", GROUP, cmd);
      c.bot(
        "Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e l'audio non potrà più essere modificato. Sei sicuro?",
        GROUP,
        cmd
      );
    }
    expect(c.bot('Oggetto reso usabile con successo!', GROUP)).toMatchObject({ ambiguous: 2 });
    // Too long after its last step, a flow is no candidate.
    c.later(FLOW_ACTIVE_MS + 1);
    expect(c.bot('Oggetto reso usabile con successo!', GROUP)).not.toHaveProperty('of');
  });

  it('follows a script’s progress, and the bot’s replies no step to a player in a flow', () => {
    const c = chat();
    const cmd = c.player('bob', '/generautilizzo');
    c.bot("Inserisci il nome dell'oggetto che vuoi rendere usabile.", GROUP, cmd);
    c.bot(
      'Manda il file dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti.',
      GROUP,
      cmd
    );
    expect(c.bot('Elaborazione del file in corso...', GROUP, cmd)).toMatchObject({
      of: { player: 'bob' },
    });
    expect(
      c.bot('Script compilato con successo! Di seguito il risultato di esecuzione: ok', GROUP)
    ).toMatchObject({
      of: { player: 'bob', how: 'order' },
    });
    // A reply no step to their text: unread input, told whole, the flow kept.
    const text = c.player('bob', 'eccolo');
    expect(c.bot('Un messaggio qualunque', GROUP, text)).toMatchObject({
      inFlow: true,
      of: { player: 'bob', flow: 'utility' },
      refused: { step: 'unread', reason: 'other', text: 'Un messaggio qualunque' },
    });
    // A command of theirs answered unread: none of a step, but they are free.
    expect(c.bot('Un messaggio qualunque', GROUP, c.player('bob', '/generaoggetto'))).toMatchObject(
      {
        toCommand: 'item',
        answered: { player: 'bob' },
        news: { open: false, step: null },
      }
    );
    // Closed, progress with no command is none of a flow's; with one, its.
    expect(
      c.bot('Script compilato con successo! Di seguito il risultato di esecuzione: ok', GROUP)
    ).not.toHaveProperty('of');
    const again = c.player('bob', '/generautilizzo');
    expect(c.bot('Elaborazione del file in corso...', GROUP, again)).toMatchObject({
      of: { player: 'bob' },
    });
  });

  it('waits for input while open at a prompt, a picker or a retry; not at its progress or after', () => {
    const c = chat();
    expect(c.watch.waitsForInput()).toBe(false);
    const cmd = c.owner('/generautilizzo');
    c.bot("Inserisci il nome dell'oggetto che vuoi rendere usabile.", DM, cmd);
    expect(c.watch.waitsForInput()).toBe(true);
    c.bot('Non è stato trovato nessun oggetto non usabile con questo nome. Riprova.', DM, cmd);
    expect(c.watch.waitsForInput()).toBe(true);
    c.bot('Elaborazione del file in corso...', DM, cmd);
    expect(c.watch.flowOf()).toMatchObject({ open: true, step: 'progress' });
    expect(c.watch.waitsForInput()).toBe(false);
    c.bot(
      "Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e lo script non potrà più essere modificato. Sei sicuro?",
      DM,
      cmd
    );
    expect(c.watch.waitsForInput()).toBe(false);
    // A picker; another player's flow is theirs alone.
    const recipe = c.owner('/generaricetta');
    c.bot(INGREDIENTS, DM, recipe);
    expect(c.watch.waitsForInput()).toBe(true);
    c.bot('Operazione annullata.');
    expect(c.watch.waitsForInput()).toBe(false);
    c.bot(PROMPT, GROUP, c.player('bob', '/generaoggetto'));
    expect([c.watch.waitsForInput(), c.watch.waitsForInput('bob')]).toEqual([false, true]);
  });

  it('names the owner by their sends too, and keeps the flows across a restart', () => {
    const c = chat(undefined, undefined);
    c.watch.sent({ chat: GROUP, id: 'sent-1', command: '/generaguardiano', t: T0 }, 'alice');
    c.watch.sent({ chat: GROUP, t: T0 }, 'alice');
    expect(c.bot('Inserisci il nome del guardiano senza emoji.', GROUP, 'sent-1')).toMatchObject({
      news: { open: true, flow: 'guardian', player: 'alice', owner: true },
    });
    const again = chat(c.watch.kept());
    expect(again.watch.flowOf()).toMatchObject({ open: true, flow: 'guardian', chat: GROUP });
    // A step in private after the restart: the owner's flow, its command not heard.
    expect(again.bot('Operazione annullata.')).toMatchObject({
      news: { open: false, flow: 'guardian', step: 'cancel', player: 'alice' },
    });
    // A player with no username is no one.
    expect(again.bot(PROMPT, GROUP, again.player('', '/generaoggetto'))).not.toHaveProperty('of');
  });

  it('keeps a thousand players’ flows, the closed one longest unchanged dropped first', () => {
    const c = chat();
    for (let i = 0; i <= 1000; i++) {
      const cmd = c.player(`p${i}`, '/generaoggetto');
      c.bot(CONFIRM('una pigna'), GROUP, cmd);
    }
    const kept = c.watch.kept();
    expect(kept).toHaveLength(1000);
    expect(kept.some((f) => f.player === 'p0')).toBe(false);
  });
});

describe('the flows, each by their key (game-bots 0.67.1)', () => {
  it('keeps a player by their id, else their username, and moves the username to the id once known', () => {
    const watch = new FlowWatch('LoreGameBot', [], (u, id) => id ?? u);
    let n = 0;
    const hear = (m: Omit<Heard, 'id' | 'time'>) => {
      const id = String(++n);
      return [id, watch.hear({ ...m, id, time: T0 + n * 1000 }, '1000')] as const;
    };
    // Bob, by the id his message carries; Carol, by her username alone.
    const [bobs] = hear({
      chat: GROUP,
      senderUsername: 'bob',
      senderId: '2000',
      text: '/generaoggetto',
    });
    expect(
      hear({ chat: GROUP, senderUsername: 'LoreGameBot', text: PROMPT, replyTo: bobs })[1]
    ).toMatchObject({ news: { player: '2000', owner: false } });
    const [carols] = hear({ chat: GROUP, senderUsername: 'carol', text: '/generaoggetto' });
    hear({ chat: GROUP, senderUsername: 'LoreGameBot', text: PROMPT, replyTo: carols });
    // The owner's, its player the key the parser gives.
    const [mine] = hear({ chat: DM, senderUsername: 'alice', own: true, text: '/generaoggetto' });
    expect(
      hear({ chat: DM, senderUsername: 'LoreGameBot', text: PROMPT, replyTo: mine })[1]
    ).toMatchObject({ news: { player: '1000', owner: true } });
    expect(watch.usernames()).toEqual(['carol']);
    // Carol's id known: her flow moves to it, and a reply to her command is hers by it.
    expect(watch.link('3000', 'Carol')).toBe(true);
    expect(watch.flowOf('3000')).toMatchObject({ player: '3000', open: true });
    expect(watch.flowOf('carol')).toBeUndefined();
    expect(watch.link('3000', 'carol')).toBe(false);
    expect(
      hear({
        chat: GROUP,
        senderUsername: 'LoreGameBot',
        text: CONFIRM('una pigna'),
        replyTo: carols,
      })[1]
    ).toMatchObject({ of: { player: '3000' }, news: { open: false, player: '3000' } });
    // Kept by both: the id's wins; the owner's flow kept by their username moves to their id.
    const kept = new FlowWatch('LoreGameBot', [
      { ...(watch.flowOf('3000') as Flow), player: 'dave' },
      { ...(watch.flowOf('2000') as Flow), player: '4000' },
      { ...(watch.flowOf() as Flow), player: 'alice' },
    ]);
    expect(kept.link('4000', 'dave')).toBe(true);
    expect(kept.flowOf('4000')).toMatchObject({ open: true });
    expect(kept.link('1000', 'alice')).toBe(true);
    expect(kept.flowOf()).toMatchObject({ player: '1000', owner: true });
  });
});

describe('a refusal in a flow', () => {
  const recipe = (name: string) =>
    `/ricetta ${name}\n\n@alice, prendi in mano:\n- una rapa [B1] x1\n\ne mescoli.\n\nOttieni: 1x il brodo [L1]!\n\nCosto: 60₭`;

  it('is told with why, its amounts, and the cost its confirmation said', () => {
    const c = chat();
    const cmd = c.owner('/generaricetta');
    c.bot(recipe('La zuppa'), DM, cmd);
    expect(c.bot('Devi avere almeno 60 ₭!')).toMatchObject({
      of: { player: 'alice', flow: 'recipe' },
      refused: { reason: 'coins', coins: 60, cost: 60, step: 'refusal', command: false },
    });
    // The flow over, the same words are of no flow.
    expect(c.bot('Devi avere almeno 60 ₭!')).not.toHaveProperty('refused');
    // No generator held, to the command itself; the same to a command of another kind is none's.
    expect(c.bot("Non possiedi l'oggetto!", DM, c.owner('/generaoggetto'))).toMatchObject({
      refused: { reason: 'item', command: true, cost: null },
    });
    expect(c.bot("Non possiedi l'oggetto!", DM, c.owner('/usa pigna'))).not.toHaveProperty(
      'refused'
    );
  });
});

describe('messages heard out of order', () => {
  const ASK_NAME = "Inserisci il nome dell'oggetto che vuoi rendere usabile.";
  const ASK_CONTENT =
    'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.';
  const RUN = 'Script compilato con successo! Di seguito il risultato di esecuzione: ok';
  const USABLE = (what: string) =>
    `Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e ${what} non potrà più essere modificato. Sei sicuro?`;
  const bot = (id: string, text: string, replyTo?: string) => ({
    chat: GROUP,
    senderUsername: 'LoreGameBot',
    id,
    time: T0,
    text,
    ...(replyTo === undefined ? {} : { replyTo }),
  });
  const player = (senderUsername: string, id: string, text: string) => ({
    chat: GROUP,
    senderUsername,
    id,
    time: T0,
    text,
  });

  it('gives a step replying to a message not heard to no one, until it is heard', () => {
    const w = new FlowWatch('LoreGameBot');
    w.hear(player('carol', '1', '/generaoggetto'), 'alice');
    w.hear(bot('2', PROMPT, '1'), 'alice');
    // The answer to bob's command, before it: not carol's, whose flow is open there.
    const early = bot('4', PROMPT, '3');
    expect(w.hear(early, 'alice')).toEqual({ step: expect.anything() });
    expect(w.flowOf('bob')).toBeUndefined();
    expect(w.hear(player('bob', '3', '/generaoggetto'), 'alice')).toEqual({});
    expect(w.takeLate()).toMatchObject([
      { m: early, heard: { of: { player: 'bob' }, news: { open: true, player: 'bob' } } },
    ]);
    expect(w.takeLate()).toEqual([]);
    // The owner's, told by a shell player after its answer.
    w.hear(bot('6', PROMPT, '5'), 'alice');
    w.sent({ chat: GROUP, id: '5', command: '/generaoggetto', t: T0 }, 'alice');
    expect(w.takeLate()).toMatchObject([{ heard: { of: { player: 'alice', owner: true } } }]);
  });

  it('moves nothing back on a step sent before the flow’s last one', () => {
    const w = new FlowWatch('LoreGameBot');
    w.hear(player('bob', '1', '/generaoggetto'), 'alice');
    w.hear(bot('4', CONFIRM('una pigna'), '1'), 'alice');
    const late = w.hear(bot('2', PROMPT, '1'), 'alice');
    expect(late).toMatchObject({ of: { player: 'bob', flow: 'item' } });
    expect(late).not.toHaveProperty('news');
    expect(w.flowOf('bob')).toMatchObject({ open: false, step: 'confirmation' });
  });

  it('gives a trial run replying to nothing to the one whose script it is, moving no other', () => {
    const w = new FlowWatch('LoreGameBot');
    for (const [who, id] of [
      ['bob', '1'],
      ['carol', '3'],
    ] as const) {
      w.hear(player(who, id, '/generautilizzo'), 'alice');
      w.hear(bot(String(Number(id) + 1), ASK_CONTENT, id), 'alice');
    }
    const document = { name: 'pigna.ts', mime: 'video/mp2t', size: 3 };
    w.hear({ ...player('carol', '5', ''), media: { kind: 'file' }, document }, 'alice');
    expect(w.hear(bot('6', RUN), 'alice')).toMatchObject({ of: { player: 'carol' } });
    expect(w.waitsForInput('bob')).toBe(true);
    // Once more after her confirmation: hers still, opening nothing.
    w.hear(bot('7', USABLE('lo script'), '3'), 'alice');
    const again = w.hear(bot('8', RUN), 'alice');
    expect(again).toMatchObject({ of: { player: 'carol' } });
    expect(again).not.toHaveProperty('news');
    expect(w.waitsForInput('bob')).toBe(true);
    // Two outcomes of two confirmed there, told apart by their words.
    w.hear(bot('9', USABLE('il messaggio'), '1'), 'alice');
    expect(w.hear(bot('10', 'Oggetto reso usabile con successo!'), 'alice')).toMatchObject({
      of: { player: 'bob', how: 'name' },
    });
  });

  it('keeps what a flow’s player sent across a restart, a store of 0.86.0’s input too', () => {
    const w = new FlowWatch('LoreGameBot');
    w.hear(player('bob', '1', '/generautilizzo'), 'alice');
    w.hear(bot('2', ASK_NAME, '1'), 'alice');
    w.hear(bot('4', ASK_CONTENT, '1'), 'alice');
    w.hear(player('bob', '5', 'Ciao a chi mi usa.'), 'alice');
    w.hear(player('carol', '6', 'buongiorno'), 'alice');
    const said = w.keptSaid(T0);
    expect(said).toMatchObject([
      { id: '1', kind: 'utility' },
      { id: '5', content: { text: 'Ciao a chi mi usa.' } },
    ]);
    const back = new FlowWatch('LoreGameBot', w.kept());
    back.recall(said, w.keptSteps(said, T0));
    back.hear(bot('7', USABLE('il messaggio'), '1'), 'alice');
    expect(back.holding(GROUP, '7')).toMatchObject({
      content: { message: '5', text: 'Ciao a chi mi usa.' },
      sought: null,
    });
    expect(back.holding(GROUP, '7')?.content).not.toHaveProperty('unsure');
    expect(back.holding(GROUP, '8')).toBeUndefined();
    // As 0.86.0 kept it: the flow with its input, the messages without what they carried.
    const input = { chat: GROUP, message: '5', media: null, kind: 'text' as const, text: 'Ciao.' };
    const older = new FlowWatch(
      'LoreGameBot',
      w.kept().map((f) => ({ ...f, input }))
    );
    older.recall(said.map(({ content: _, ...s }) => s));
    expect(older.kept()[0]).not.toHaveProperty('input');
    older.hear(bot('6', ASK_CONTENT, '1'), 'alice');
    older.hear(player('bob', '7', 'Ciao davvero.'), 'alice');
    older.hear(bot('8', USABLE('il messaggio'), '1'), 'alice');
    expect(older.holding(GROUP, '8')).toMatchObject({ content: { text: 'Ciao davvero.' } });
    expect(w.whoseIs(GROUP, '5', 'alice')).toEqual({ player: 'bob', owner: false });
    expect(w.whoseIs(GROUP, '99', 'alice')).toBeUndefined();
  });
});

describe('an answer to a command that is no /genera… (#38)', () => {
  const MANY =
    'Troppi oggetti trovati con quel nome (gemma)\n  - una gemma blu [B1]\n  - una gemma rossa [B2]';

  it('is that command’s, never a flow’s step: a /usa refused, in private and in the group', () => {
    const c = chat();
    // A recipe flow, closed long ago: its kind would have named the phantom.
    c.bot(INGREDIENTS, DM, c.owner('/generaricetta'));
    c.bot('Operazione annullata.');
    const usa = c.owner('/usa gemma');
    expect(c.bot(MANY, DM, usa)).toEqual({ answered: { player: 'alice', owner: true } });
    expect(c.watch.flowOf()).toMatchObject({ open: false });
    expect(c.watch.waitsForInput()).toBe(false);
    // In the group, another player's.
    const bobs = c.player('bob', '/usa@LoreGameBot gemma');
    expect(c.bot(MANY, GROUP, bobs)).toEqual({ answered: { player: 'bob', owner: false } });
    expect(c.watch.flowOf('bob')).toBeUndefined();
    // Any other step replying to such a command: no flow either.
    expect(c.bot(PROMPT, GROUP, c.player('bob', '/lore'))).not.toHaveProperty('news');
    expect(c.watch.flowOf('bob')).toBeUndefined();
  });

  it('is the flow’s while it waits for input, which took the command; a genuine ambiguity opens its retry', () => {
    const c = chat();
    // `/generautilizzo`: the item's name typed as a command is its input; the retry, the flow's.
    const cmd = c.owner('/generautilizzo');
    c.bot("Inserisci il nome dell'oggetto che vuoi rendere usabile.", DM, cmd);
    const typed = c.owner('/usa gemma');
    expect(c.bot(MANY, DM, typed)).toMatchObject({ of: { flow: 'utility' }, changed: true });
    expect(c.watch.waitsForInput()).toBe(true);
    // Its ambiguity replying to the `/generautilizzo` itself: the flow's retry too.
    expect(c.bot(MANY, DM, cmd)).toMatchObject({ of: { flow: 'utility', how: 'reply' } });
    expect(c.watch.flowOf()).toMatchObject({ open: true, flow: 'utility', step: 'retry' });
    // A fresh one, its first answer the ambiguity: it opens.
    c.bot('Operazione annullata.');
    const bobs = c.player('bob', '/generablueprint');
    expect(c.bot(MANY, GROUP, bobs)).toMatchObject({
      news: { open: true, flow: 'blueprint', step: 'retry', player: 'bob' },
    });
  });

  it('frees a player whose flow works on a file, as any answer to a command', () => {
    const c = chat();
    const cmd = c.owner('/generautilizzo');
    c.bot("Inserisci il nome dell'oggetto che vuoi rendere usabile.", DM, cmd);
    c.owner('una gemma');
    c.bot('Elaborazione del file in corso...', DM, cmd);
    expect(c.watch.flowOf()).toMatchObject({ open: true, step: 'progress' });
    expect(c.bot(MANY, DM, c.owner('/usa gemma'))).toMatchObject({
      answered: { owner: true },
      news: { open: false, flow: 'utility', step: null },
    });
  });
});
