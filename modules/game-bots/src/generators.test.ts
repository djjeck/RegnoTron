import { describe, expect, it } from 'vitest';
import {
  fitsWhat,
  FLOOD_GUARD,
  FLOW_COMMANDS,
  flowCommandOf,
  type FlowKind,
  type FlowStep,
  GENERATION_WAIT_MS,
  GenerationWatch,
  generatorStepOf,
  parseBox,
  parseGenerated,
  parseGenerationAsked,
  pictureKindOf,
  PRESSED_MS,
  previewPictureOf,
} from './generators.ts';

// Invented names; the bot's own words are the game's.
const MADE = 'La tua idea si materializza... hai generato ';

describe('a generator’s confirmation', () => {
  it('reads what each kind is about to make, and what it costs', () => {
    expect(parseGenerationAsked("Stai per generare l'oggetto una pigna. Sei sicuro?")).toEqual({
      kind: 'item',
      name: 'una pigna',
      text: null,
      code: null,
      cost: 0,
      what: null,
    });
    expect(
      parseGenerationAsked("Stai per generare l'oggetto una pigna per la stagione X. Sei sicuro?")
    ).toMatchObject({ kind: 'item', name: 'una pigna' });
    expect(parseGenerationAsked('Stai per generare il guardiano Gino. Sei sicuro?')).toMatchObject({
      kind: 'guardian',
      name: 'Gino',
    });
    expect(parseGenerationAsked('Stai per generare la stagione Fango. Sei sicuro?')).toMatchObject({
      kind: 'season',
      name: 'Fango',
    });
    // Each with its place's code, where it names one before its text.
    for (const [story, code] of [
      ['Stai per generare una nuova storia che recita: Un drago dorme.', null],
      ['Stai per generare una storia [B3] per Il Bene che recita: Un drago dorme.', 'B3'],
      ['Stai per aggiungere una storia per la stagione Fango: Un drago dorme.', null],
      ['Stai per generare una nuova storia che recita:\nUn drago dorme.\n\nSei sicuro?', null],
      // As the bot writes it: in quotes, a full stop, its question.
      ['Stai per generare una nuova storia che recita: "Un drago dorme.". Sei sicuro?', null],
      [
        'Stai per aggiungere una storia per Il Bosco Inventato ⛅️ [B1] che recita: "Un drago dorme.". Sei sicuro?',
        'B1',
      ],
      [
        'Stai per aggiungere una storia per la stagione Il Bosco 2 [M2] che recita: "Un drago dorme [B9].". Sei sicuro?',
        'M2',
      ],
      [
        'Stai per aggiungere una storia per tutte le stagioni 🌍 che recita: "Un drago dorme.". Sei sicuro?',
        null,
      ],
    ] as const)
      expect(parseGenerationAsked(story)).toEqual({
        kind: 'story',
        name: null,
        text: story.includes('[B9]') ? 'Un drago dorme [B9].' : 'Un drago dorme.',
        code,
        cost: 0,
        what: null,
      });
    // A story's text runs over lines as its player wrote it; one reciting nothing has none.
    expect(
      parseGenerationAsked('Stai per generare una nuova storia che recita: Riga uno.\nRiga due.')
    ).toMatchObject({ text: 'Riga uno.\nRiga due.' });
    // Its own quotes kept, only those around it gone.
    expect(
      parseGenerationAsked(
        'Stai per generare una nuova storia che recita: ""Ciao," disse.\n\nRiga due.". Sei sicuro?'
      )
    ).toMatchObject({ text: '"Ciao," disse.\n\nRiga due.' });
    expect(parseGenerationAsked('Stai per generare una nuova storia che recita: ')).toMatchObject({
      kind: 'story',
      text: null,
    });
    expect(
      parseGenerationAsked("Stai per rendere usabile l'oggetto una pigna. Lo script …")
    ).toMatchObject({ kind: 'utility', name: 'una pigna', what: null });
    // What it holds, as its confirmation names it, in the bot's words (#33); a name with " e " kept.
    for (const [what, ending] of [
      ['il messaggio', 'o'],
      ["l'audio", 'o'],
      ['lo script', 'o'],
      ['la GIF', 'a'],
      ["l'immagine", 'a'],
    ] as const)
      expect(
        parseGenerationAsked(
          `Stai per rendere usabile l'oggetto pane e sale. Questa operazione non può essere annullata e ${what} non potrà più essere modificat${ending}. Sei sicuro?`
        )
      ).toEqual({ kind: 'utility', name: 'pane e sale', text: null, code: null, cost: 0, what });
    // A name with a full stop of its own, whole (the catalogue's name).
    expect(
      parseGenerationAsked(
        "Stai per rendere usabile l'oggetto un sasso. Anzi, due. Questa operazione non può essere annullata e lo script non potrà più essere modificato. Sei sicuro?"
      )
    ).toMatchObject({ name: 'un sasso. Anzi, due', what: 'lo script' });
    expect(
      parseGenerationAsked(
        "Stai per assemblare l'equipaggiamento un mestolo. L'assemblaggio consuma il generatore e 1.500₭. Sei sicuro?"
      )
    ).toEqual({
      kind: 'equipment',
      name: 'un mestolo',
      text: null,
      code: null,
      cost: 1500,
      what: null,
    });
    expect(
      parseGenerationAsked(
        "Stai per duplicare l'equipaggiamento un mestolo [M4] dal tuo inventario. Sei sicuro?"
      )
    ).toMatchObject({ kind: 'blueprint', name: 'un mestolo [M4]' });
    expect(
      parseGenerationAsked(
        'Stai per duplicare un equipaggiamento assemblato dal tuo inventario. Sei sicuro?'
      )
    ).toMatchObject({ kind: 'blueprint', name: null });
    expect(parseGenerationAsked('Stai per fare altro.')).toBeUndefined();
  });
});

describe('a generator’s outcome', () => {
  it('reads what each kind made, its reward and a season’s removal', () => {
    expect(parseGenerated(`${MADE}una pigna (3 - 5) [B2] [cibo]!\n\nHai ottenuto 1.000₭!`)).toEqual(
      {
        kind: 'item',
        name: 'una pigna',
        code: 'B2',
        gained: null,
        reward: 1000,
        removed: null,
        extra: { tags: ['cibo'], level: { low: 3, high: 5 } },
      }
    );
    // Brackets before the rarity are the name's.
    expect(parseGenerated(`${MADE}una pigna [Y] [secca] [B2]!`)).toMatchObject({
      name: 'una pigna [Y] [secca]',
      code: 'B2',
      extra: { tags: [], level: null },
    });
    expect(parseGenerated(`${MADE}il guardiano Gino [L3]!`)).toMatchObject({
      kind: 'guardian',
      name: 'Gino',
      code: 'L3',
    });
    expect(
      parseGenerated(
        `${MADE}la stagione Fango [B4]!\n\nTutti i generatori di stagione de Il Bene 😇 sono stati rimossi!`
      )
    ).toMatchObject({ kind: 'season', name: 'Fango', code: 'B4', removed: 'Bene' });
    expect(parseGenerated(`${MADE}una nuova storia [🌍]!`)).toMatchObject({
      kind: 'story',
      code: '🌍',
    });
    expect(parseGenerated(`${MADE}una nuova storia [M2] per Il Male!`)).toMatchObject({
      kind: 'story',
      code: 'M2',
    });
    expect(parseGenerated('Script installato con successo!')).toMatchObject({ kind: 'utility' });
    expect(
      parseGenerated(
        'Il tuo equipaggiamento prende forma... hai assemblato e ottenuto 1x un mestolo [M4] [equipaggiabile 🗡]!'
      )
    ).toMatchObject({
      kind: 'equipment',
      name: 'un mestolo',
      gained: { item: 'un mestolo', rarity: 'M4', tags: ['equipaggiabile 🗡'], level: null },
    });
    expect(parseGenerated('Hai duplicato un mestolo [M4]!')).toMatchObject({
      kind: 'blueprint',
      gained: { item: 'un mestolo' },
    });
    expect(parseGenerated(`${MADE}qualcosa di strano`)).toBeUndefined();
    expect(parseGenerated('Ciao!')).toBeUndefined();
  });
});

describe('pairing an outcome with its confirmation', () => {
  const T = Date.parse('2026-11-06T12:00:00Z');
  const bob = { player: 'bob', owner: false };
  const carol = { player: 'carol', owner: false };

  it('by the name it repeats, or the oldest story waiting in the chat', () => {
    const w = new GenerationWatch();
    expect(w.asked({ chat: 'g', text: 'Ciao' }, bob, T)).toBe(false);
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto una pigna. Sei sicuro?" }, bob, T);
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto un sasso. Sei sicuro?" }, carol, T);
    w.asked({ chat: 'g', text: 'Stai per generare una nuova storia che recita: Uno.' }, carol, T);
    w.asked({ chat: 'g', text: 'Stai per generare una nuova storia che recita: Due.' }, bob, T + 1);
    expect(w.answer({ chat: 'g', text: `${MADE}un sasso [B1]!` }, T + 2)).toMatchObject({
      player: 'carol',
      name: 'un sasso',
    });
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 3)).toMatchObject({
      player: 'carol',
      text: 'Uno.',
    });
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 4)).toMatchObject({
      player: 'bob',
      text: 'Due.',
    });
    // Another chat's, or none waiting: told all the same, of no one.
    const noOne = { player: '', owner: false, confirmation: null, text: null };
    expect(w.answer({ chat: 'h', text: `${MADE}una pigna [B1]!` }, T + 5)).toMatchObject({
      ...noOne,
      name: 'una pigna',
      code: 'B1',
    });
    expect(w.answer({ chat: 'g', text: 'Ciao' }, T + 5)).toBeUndefined();
    // A confirmation left too long is forgotten.
    expect(
      w.answer({ chat: 'g', text: `${MADE}una pigna [B1]!` }, T + GENERATION_WAIT_MS + 1)
    ).toMatchObject(noOne);
  });

  it('keeps what a confirmation of a player not known says, never another’s', () => {
    const w = new GenerationWatch();
    const unknown = { player: '', owner: false };
    const story = (text: string) =>
      `Stai per generare una nuova storia che recita: "${text}". Sei sicuro?`;
    w.asked({ chat: 'g', text: story('Uno.') }, unknown, T);
    w.asked({ chat: 'g', text: story('Due.') }, unknown, T + 1);
    w.asked({ chat: 'g', text: story('Tre.') }, bob, T + 2);
    const made = () => w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 3);
    expect(made()).toMatchObject({ ...unknown, text: 'Uno.' });
    expect(made()).toMatchObject({ ...unknown, text: 'Due.' });
    expect(made()).toMatchObject({ ...bob, text: 'Tre.' });
  });

  it('tells whether a content is of the kind its confirmation names', () => {
    expect(fitsWhat('text', "l'audio")).toBe(false);
    expect(fitsWhat('text', 'lo script')).toBe(false);
    expect(fitsWhat('voice', "l'audio")).toBe(true);
    expect(fitsWhat('script', 'lo script')).toBe(true);
    // An export tells of a file nothing more, but that it is no text.
    expect(fitsWhat('other', 'lo script')).toBe(true);
    expect(fitsWhat('other', 'il messaggio')).toBe(false);
    // A word not known, or none, says nothing.
    expect(fitsWhat('text', 'il pacco')).toBe(true);
    expect(fitsWhat('text', null)).toBe(true);
    expect(fitsWhat(undefined, "l'audio")).toBe(true);
  });

  it('an item made usable by the outcome’s words, whatever the order confirmed in', () => {
    const use = (name: string, what: string) =>
      `Stai per rendere usabile l'oggetto ${name}. Questa operazione non può essere annullata e ${what} non potrà più essere modificato. Sei sicuro?`;
    const SCRIPT = 'Script installato con successo!';
    const OBJECT = 'Oggetto reso usabile con successo!';
    const w = new GenerationWatch();
    w.asked({ chat: 'g', text: use('una pigna', 'lo script'), id: '10' }, bob, T);
    w.asked({ chat: 'g', text: use('un sasso', 'il messaggio'), id: '12' }, carol, T);
    expect(w.answer({ chat: 'g', text: OBJECT, id: '13' }, T)).toMatchObject({ name: 'un sasso' });
    expect(w.answer({ chat: 'g', text: SCRIPT, id: '14' }, T)).toMatchObject({ name: 'una pigna' });
    // Of other words alone: not sure.
    w.asked({ chat: 'g', text: use('un ramo', 'il messaggio'), id: '20' }, bob, T);
    expect(w.next({ chat: 'g', text: SCRIPT, id: '21' }, T)).toMatchObject({
      sure: false,
      waiting: { name: 'un ramo' },
    });
    // One sent before the confirmation is not its outcome, whenever heard.
    expect(w.next({ chat: 'g', text: OBJECT, id: '19' }, T)).toEqual({
      made: expect.objectContaining({ kind: 'utility' }),
      sure: false,
    });
  });

  it('two of the same words by the button just pressed, else by the order asked in', () => {
    const story = (text: string) =>
      `Stai per generare una nuova storia che recita: "${text}". Sei sicuro?`;
    const MADE_ONE = `${MADE}una nuova storia [B1]!`;
    const two = () => {
      const w = new GenerationWatch();
      // Heard the later first: by their ids all the same.
      w.asked({ chat: 'g', text: story('Due.'), id: '12' }, carol, T);
      w.asked({ chat: 'g', text: story('Uno.'), id: '10' }, bob, T);
      return w;
    };
    const w = two();
    expect(w.pressed({ chat: 'g', id: '12' }, T + 1000)).toBe(true);
    expect(w.pressed({ chat: 'g', id: '12' }, T + 1000)).toBe(false);
    expect(w.pressed({ chat: 'g', id: '99' }, T + 1000)).toBe(false);
    expect(w.answer({ chat: 'g', text: MADE_ONE, id: '13' }, T + 1000)?.text).toBe('Due.');
    expect(two().answer({ chat: 'g', text: MADE_ONE, id: '13' }, T + 1000)?.text).toBe('Uno.');
    // Pressed long before, with no outcome: cancelled.
    const cancelled = two();
    cancelled.pressed({ chat: 'g', id: '10' }, T + 1000);
    const later = T + 1000 + PRESSED_MS + 1;
    expect(cancelled.answer({ chat: 'g', text: MADE_ONE, id: '13' }, later)?.text).toBe('Due.');
    // A player's earlier one heard after their later one was left already.
    const w2 = new GenerationWatch();
    w2.asked({ chat: 'g', text: story('Seconda.'), id: '12' }, bob, T);
    w2.asked({ chat: 'g', text: story('Prima.'), id: '10' }, bob, T);
    expect(w2.kept()).toMatchObject([{ text: 'Seconda.' }]);
  });

  it('an item made usable by the name its confirmation gave', () => {
    const w = new GenerationWatch();
    w.asked(
      { chat: 'g', text: "Stai per rendere usabile l'oggetto una pigna. Lo script …" },
      bob,
      T
    );
    expect(
      w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 1)
    ).toMatchObject({ kind: 'utility', name: 'una pigna', player: 'bob', text: null });
  });

  it('an item made usable with what it holds; another kind without (#33)', () => {
    const w = new GenerationWatch();
    w.asked(
      {
        chat: 'g',
        text: "Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e l'immagine non potrà più essere modificata. Sei sicuro?",
      },
      bob,
      T
    );
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto un sasso. Sei sicuro?" }, carol, T);
    expect(
      w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 1)
    ).toMatchObject({ kind: 'utility', name: 'una pigna', what: "l'immagine" });
    expect(w.answer({ chat: 'g', text: `${MADE}un sasso [B1]!` }, T + 2)).toMatchObject({
      what: null,
      content: null,
    });
    // A confirmation a store of 0.86.0 kept, with its content.
    const content = { chat: 'p', message: '7', media: null };
    const older = { kind: 'utility', name: 'un ramo', what: 'lo script', message: '9' } as const;
    const asked = { text: null, code: null, cost: 0, chat: 'g', t: T, ...bob, ...older, content };
    expect(
      new GenerationWatch([asked]).answer({ chat: 'g', text: 'Script installato con successo!' }, T)
    ).toMatchObject({ player: 'bob', name: 'un ramo', content });
  });

  it('tells the picture a message carries: a photo, a GIF, a picture sent as a file (#33)', () => {
    expect(pictureKindOf({ media: { kind: 'photo' } })).toBe('photo');
    expect(pictureKindOf({ media: { kind: 'animation' } })).toBe('animation');
    expect(pictureKindOf({ media: { kind: 'file' }, document: { mime: 'image/png' } })).toBe(
      'file'
    );
    expect(pictureKindOf({ media: { kind: 'file' }, document: { mime: 'text/plain' } })).toBeNull();
    expect(pictureKindOf({ media: { kind: 'file' } })).toBeNull();
    expect(pictureKindOf({ media: { kind: 'audio' } })).toBeNull();
    expect(pictureKindOf({})).toBeNull();
    // A link's preview is none of them: its picture is told apart (#36).
    expect(pictureKindOf({ media: { kind: 'preview' } })).toBeNull();
  });

  it('tells a link preview that shows a picture, or may once built (#36)', () => {
    const url = 'https://example.net/a.jpg';
    expect(previewPictureOf({ media: { kind: 'preview', url, photo: true } })).toEqual({
      url,
      pending: false,
    });
    expect(previewPictureOf({ media: { kind: 'preview', photo: false, pending: true } })).toEqual({
      url: null,
      pending: true,
    });
    // Without a picture, or the network not saying (the Bot API): none.
    expect(previewPictureOf({ media: { kind: 'preview', url, photo: false } })).toBeNull();
    expect(previewPictureOf({ media: { kind: 'preview', url } })).toBeNull();
    expect(previewPictureOf({ media: { kind: 'photo' } })).toBeNull();
    expect(previewPictureOf({})).toBeNull();
  });

  it('carries its confirmation’s message id, a guardian’s photo (#31)', () => {
    const w = new GenerationWatch();
    const asked = 'Stai per generare il guardiano Gino 🐸. Sei sicuro?';
    w.asked({ chat: 'g', text: asked, id: '41' }, bob, T);
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto una pigna. Sei sicuro?" }, carol, T);
    expect(
      w.answer({ chat: 'g', text: `${MADE}il guardiano Gino 🐸 [L3]!\n\nHai ottenuto 50₭!` }, T + 1)
    ).toMatchObject({ kind: 'guardian', name: 'Gino 🐸', code: 'L3', confirmation: '41' });
    // A confirmation whose message is not known: none.
    expect(w.answer({ chat: 'g', text: `${MADE}una pigna [B1]!` }, T + 2)).toMatchObject({
      player: 'carol',
      confirmation: null,
    });
  });

  it('a story by its place first, else the oldest waiting', () => {
    const w = new GenerationWatch();
    const story = (code: string, text: string) =>
      `Stai per aggiungere una storia per la stagione Il Bosco [${code}] che recita: "${text}". Sei sicuro?`;
    w.asked({ chat: 'g', text: story('B1', 'Uno.') }, carol, T);
    w.asked({ chat: 'g', text: story('M2', 'Due.') }, bob, T + 1);
    expect(
      w.answer({ chat: 'g', text: `${MADE}una nuova storia [M2] per Il Bosco!` }, T + 2)
    ).toMatchObject({ player: 'bob', text: 'Due.', code: 'M2' });
    // A code no confirmation names: the oldest still.
    w.asked({ chat: 'g', text: story('M2', 'Tre.') }, bob, T + 3);
    expect(
      w.answer({ chat: 'g', text: `${MADE}una nuova storia [N1] per Altrove!` }, T + 4)
    ).toMatchObject({ player: 'carol', text: 'Uno.' });
    // One naming no place fits any, before one of another place.
    w.asked(
      {
        chat: 'g',
        text: 'Stai per aggiungere una storia per tutte le stagioni 🌍 che recita: "Ovunque.". Sei sicuro?',
      },
      carol,
      T + 5
    );
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [🌍]!` }, T + 6)).toMatchObject({
      player: 'carol',
      text: 'Ovunque.',
    });
  });

  it('a player asking again for a story or a use is waited for by their latest', () => {
    const w = new GenerationWatch();
    const story = (text: string) =>
      `Stai per generare una nuova storia che recita: "${text}". Sei sicuro?`;
    w.asked({ chat: 'g', text: story('Prima.') }, bob, T);
    w.asked({ chat: 'g', text: story('Altra.') }, carol, T + 1);
    w.asked({ chat: 'h', text: story('Altrove.') }, bob, T + 1);
    w.asked({ chat: 'g', text: story('Seconda.') }, bob, T + 2);
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 3)).toMatchObject({
      player: 'carol',
    });
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 4)).toMatchObject({
      player: 'bob',
      text: 'Seconda.',
    });
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 5)).toMatchObject({
      player: '',
      text: null,
    });
    expect(w.answer({ chat: 'h', text: `${MADE}una nuova storia [B1]!` }, T + 5)).toMatchObject({
      text: 'Altrove.',
    });
    const use = (name: string) => `Stai per rendere usabile l'oggetto ${name}. Lo script …`;
    w.asked({ chat: 'g', text: use('una pigna') }, bob, T);
    w.asked({ chat: 'g', text: use('un sasso') }, bob, T + 1);
    expect(
      w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 2)
    ).toMatchObject({ name: 'un sasso' });
    expect(
      w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 3)
    ).toMatchObject({ name: null, player: '' });
    // Items, named, keep each confirmation: the outcome says which.
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto una pigna. Sei sicuro?" }, bob, T);
    w.asked({ chat: 'g', text: "Stai per generare l'oggetto un sasso. Sei sicuro?" }, bob, T + 1);
    expect(w.answer({ chat: 'g', text: `${MADE}una pigna [B1]!` }, T + 2)).toMatchObject({
      player: 'bob',
    });
  });

  it('an equipment or a blueprint by the name it starts with, its cost carried', () => {
    const w = new GenerationWatch();
    w.asked(
      {
        chat: 'g',
        text: "Stai per assemblare l'equipaggiamento un mestolo. L'assemblaggio consuma il generatore e 500₭. Sei sicuro?",
      },
      bob,
      T
    );
    w.asked(
      { chat: 'g', text: 'Stai per duplicare un equipaggiamento assemblato dal tuo inventario.' },
      carol,
      T
    );
    expect(
      w.answer(
        {
          chat: 'g',
          text: 'Il tuo equipaggiamento prende forma... hai assemblato e ottenuto 1x un mestolo [M4]!',
        },
        T + 1
      )
    ).toMatchObject({ player: 'bob', cost: 500 });
    expect(w.answer({ chat: 'g', text: 'Hai duplicato un sasso [B1]!' }, T + 2)).toMatchObject({
      player: 'carol',
      cost: 0,
    });
  });
});

describe('the moving box', () => {
  it('reads whose it was and what it held, a name over lines', () => {
    expect(
      parseBox(
        'bob, apri lo scatolone 📦 e trovi:\n> una pigna [B1]\n> un mestolo\nlungo (2 - 4) [M4] [equipaggiabile 🗡]'
      )
    ).toEqual({
      player: 'bob',
      found: [
        { item: 'una pigna', rarity: 'B1', tags: [], level: null },
        {
          item: 'un mestolo\nlungo',
          rarity: 'M4',
          tags: ['equipaggiabile 🗡'],
          level: { low: 2, high: 4 },
        },
      ],
    });
    expect(parseBox('bob, apri lo scatolone 📦 e trovi:')).toBeUndefined();
    expect(parseBox('bob, apri lo scatolone 📦 e trovi:\nniente')).toBeUndefined();
    expect(parseBox('bob, apri lo scatolone 📦 e trovi:\n> una pigna')).toBeUndefined();
    expect(parseBox('Ciao')).toBeUndefined();
  });
});

// Every step of every flow, the bot's words as the game's, the names invented (#27).
const PICKER = 'Seleziona una stagione.\nAttualmente selezionata: Il Bosco Inventato ⛅️ [B1].';
const INGREDIENTS = 'Seleziona ingredienti per la ricetta';
const STEPS: [string, FlowKind | null, FlowStep][] = [
  // Shared by every flow.
  ['Operazione annullata.', null, 'cancel'],
  ["Non possiedi l'oggetto!", null, 'refusal'],
  [FLOOD_GUARD, null, 'refusal'],
  ['Devi avere almeno 50 ₭!', null, 'refusal'],
  ['Devi avere almeno 1.000 ₭!', null, 'refusal'],
  ['Devi essere almeno di livello 5!', null, 'refusal'],
  [
    'Non sei registrato! Usa /registrami per registrarti o /help per informazioni sul gioco.',
    null,
    'refusal',
  ],
  // Shared by some.
  [
    "La lunghezza del nome dev'essere superiore a 3 caratteri e inferiore a 40! Riprova.",
    null,
    'retry',
  ],
  ['Non puoi usare emoji nel nome! Riprova.', null, 'retry'],
  ['Manda solo emoji! Riprova.', null, 'retry'],
  ["Manda un'immagine valida!", null, 'retry'],
  [
    'Troppi oggetti trovati con quel nome (pigna)\n  - una pigna [B1]\n  - una pigna d’oro [B2]',
    null,
    'retry',
  ],
  // The season picker: each page, a place tapped, everywhere, without its page line, on one line.
  [`${PICKER}\nPagina 1/3`, null, 'picker'],
  [`${PICKER}\nPagina 3/3`, null, 'picker'],
  [
    'Seleziona una stagione.\nAttualmente selezionata: Tutte le stagioni 🌍.\nPagina 2/3',
    null,
    'picker',
  ],
  [PICKER, null, 'picker'],
  ['Seleziona una stagione. Attualmente selezionata: Il Bosco Inventato ⛅️ [B1]', null, 'picker'],
  ['Usa i bottoni qui sopra per selezionare la stagione.', null, 'retry'],
  // /generaoggetto
  ["Inserisci il nome dell'oggetto.", 'item', 'prompt'],
  ["Manda il nome dell'oggetto!", 'item', 'retry'],
  ['Non puoi generare oggetti in questa stagione!', 'item', 'refusal'],
  ["L'oggetto esiste già!", 'item', 'refusal'],
  [
    "Stai per generare l'oggetto una pigna per la stagione Il Bosco Inventato ⛅️ [B1]. Sei sicuro?",
    'item',
    'confirmation',
  ],
  ["Stai per generare l'oggetto una pigna. Sei sicuro?", 'item', 'confirmation'],
  [`${MADE}una pigna [B1]!\n\nHai ottenuto 10₭!`, 'item', 'outcome'],
  // /generastoria
  ['Inserisci il testo della storia.', 'story', 'prompt'],
  [
    "La lunghezza della storia dev'essere superiore a 100 caratteri e inferiore a 700! Riprova.",
    'story',
    'retry',
  ],
  ["Vuoi aggiungere un'immagine alla storia? Manda una foto (max 3MB).", 'story', 'prompt'],
  ['Manda una foto o tocca "Salta immagine".', 'story', 'retry'],
  ['Non puoi generare storie in questa stagione!', 'story', 'refusal'],
  [
    'Stai per aggiungere una storia per Il Bosco Inventato ⛅️ [B1] che recita: "Un drago dorme.". Sei sicuro?',
    'story',
    'confirmation',
  ],
  [
    'Stai per aggiungere una storia per tutte le stagioni 🌍 che recita: "Un drago dorme.". Sei sicuro?',
    'story',
    'confirmation',
  ],
  [
    'Stai per generare una storia [B1] per Il Bene che recita: "Un drago dorme.". Sei sicuro?',
    'story',
    'confirmation',
  ],
  [`${MADE}una nuova storia [B1] per Il Bene!\n\nHai ottenuto 10₭!`, 'story', 'outcome'],
  [
    `${MADE}una nuova storia [🌍] per tutte le stagioni 🌍!\n\nHai ottenuto 10₭!`,
    'story',
    'outcome',
  ],
  // /generaguardiano
  ['Inserisci il nome del guardiano senza emoji.', 'guardian', 'prompt'],
  ["Inserisci l'emoji del guardiano.", 'guardian', 'prompt'],
  ["Manda un'immagine per il guardiano (massimo 3MB).", 'guardian', 'prompt'],
  ['Manda il nome del guardiano!', 'guardian', 'retry'],
  ['Non puoi generare un guardiano per questa fazione!', 'guardian', 'refusal'],
  ['Stai per generare il guardiano Gino 🐸. Sei sicuro?', 'guardian', 'confirmation'],
  [`${MADE}il guardiano Gino 🐸 [L3]!\n\nHai ottenuto 10₭!`, 'guardian', 'outcome'],
  // /generastagione
  ['Puoi generare una nuova stagione solo da [B5]!', 'season', 'refusal'],
  ['Non puoi generare una stagione per questa fazione!', 'season', 'refusal'],
  ['Inserisci il nome della stagione senza emoji.', 'season', 'prompt'],
  ["Inserisci l'emoji della stagione.", 'season', 'prompt'],
  ["Manda un'immagine per la stagione (massimo 3MB).", 'season', 'prompt'],
  ['Stai per generare la stagione Fango 🟤. Sei sicuro?', 'season', 'confirmation'],
  [
    `${MADE}la stagione Fango 🟤 [B6]!\n\nHai ottenuto 10₭!\n\nTutti i generatori di stagione de Il Bene sono stati rimossi!`,
    'season',
    'outcome',
  ],
  // /generautilizzo, and its older wordings.
  ["Inserisci il nome dell'oggetto che vuoi rendere usabile.", 'utility', 'prompt'],
  ["Inserisci il nome dell'oggetto da te creato che vuoi rendere usabile.", 'utility', 'prompt'],
  ['Non è stato trovato nessun oggetto non usabile con questo nome. Riprova.', 'utility', 'retry'],
  [
    'Non è stato trovato nessun oggetto non usabile da te creato con questo nome. Riprova.',
    'utility',
    'retry',
  ],
  [
    'Manda un messaggio, una foto, un file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti solo per gli script.',
    'utility',
    'prompt',
  ],
  [
    'Manda il file audio o dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti.',
    'utility',
    'prompt',
  ],
  [
    'Manda il file dello script TypeScript. Verrà fatta una prova di esecuzione senza argomenti.',
    'utility',
    'prompt',
  ],
  ['Manda il file dello script in formato .ts!', 'utility', 'retry'],
  ['Manda il file dello script in formato .ts o un file audio!', 'utility', 'retry'],
  ['Elaborazione del file in corso...', 'utility', 'progress'],
  [
    'Script compilato con successo! Di seguito il risultato di esecuzione: \n\nciao',
    'utility',
    'progress',
  ],
  ['Errore durante la compilazione dello script, riprova: un errore', 'utility', 'retry'],
  ['Il file supera la dimensione massima di 3MB! Riprova.', 'utility', 'retry'],
  ['Il file supera la dimensione massima di caricamento di 20MB! Riprova.', 'utility', 'retry'],
  [
    "Stai per rendere usabile l'oggetto una pigna. Questa operazione non può essere annullata e l'audio non potrà più essere modificato. Sei sicuro?",
    'utility',
    'confirmation',
  ],
  ['Oggetto reso usabile con successo!', 'utility', 'outcome'],
  ['Script installato con successo!', 'utility', 'outcome'],
  // /generaequipaggiamento
  ["Inserisci il nome dell'equipaggiamento.", 'equipment', 'prompt'],
  [
    "Stai per assemblare l'equipaggiamento una spada. L'assemblaggio consuma il generatore e 50₭. Sei sicuro?",
    'equipment',
    'confirmation',
  ],
  [
    'Il tuo equipaggiamento prende forma... hai assemblato e ottenuto 1x una spada (1 - 3) [B1] [equipaggiabile 🗡]!',
    'equipment',
    'outcome',
  ],
  // /generablueprint
  ["Inserisci il nome dell'equipaggiamento assemblato da duplicare.", 'blueprint', 'prompt'],
  ['Non hai nessun oggetto con questo nome nel tuo inventario. Riprova.', 'blueprint', 'retry'],
  ["L'oggetto non è equipaggiabile! Riprova.", 'blueprint', 'retry'],
  [
    "Stai per duplicare l'equipaggiamento una spada (1 - 3) [B1] [equipaggiabile 🗡] dal tuo inventario. Il blueprint verra' consumato. Sei sicuro?",
    'blueprint',
    'confirmation',
  ],
  [
    "Stai per duplicare un equipaggiamento assemblato dal tuo inventario. Il blueprint verra' consumato. Sei sicuro?",
    'blueprint',
    'confirmation',
  ],
  ['Hai duplicato una spada (1 - 3) [B1] [equipaggiabile 🗡]!', 'blueprint', 'outcome'],
  // /generaricetta: its picker, filtered or not, its ingredients listed, the limit, confirmed.
  [`${INGREDIENTS}\nSelezionati: 0/7 (minimo 3)\n\nPagina 1/4`, 'recipe', 'picker'],
  [
    `${INGREDIENTS}\nFiltro attivo: Nessuno\nSelezionati: 3/7 (minimo 3)\n\nIngredienti selezionati (per tier):\n▫️ una pigna\n⚠️ Limite massimo di oggetti [L2] raggiunto\n\nPagina 2/4`,
    'recipe',
    'picker',
  ],
  // A filter applied (`Resetta filtri 🔄` among its buttons), a page with nothing to select.
  [
    `${INGREDIENTS}\nFiltro attivo: Il Male 👿\nSelezionati: 0/7 (minimo 3)\n\nNessun oggetto selezionabile in questa pagina.`,
    'recipe',
    'picker',
  ],
  ['Ingredienti confermati (3/7).', 'recipe', 'picker'],
  ['Usa i bottoni qui sopra per selezionare gli ingredienti.', 'recipe', 'retry'],
  ["Inserisci il nome dell'oggetto che verrà creato.", 'recipe', 'prompt'],
  ['Inserisci il nome della ricetta.', 'recipe', 'prompt'],
  ['Manda il nome della ricetta!', 'recipe', 'retry'],
  ['Inserisci la descrizione della ricetta.', 'recipe', 'prompt'],
  [
    "La lunghezza della descrizione dev'essere tra 100 e 700 caratteri! Riprova.",
    'recipe',
    'retry',
  ],
  [
    '/ricetta La zuppa\n\n@alice, prendi in mano:\n- una pigna [B1] x1\n- un sasso [B1] x1\n- un mestolo [B2] x1\n\ne una zuppa calda.\n\nOttieni: 1x una zuppa [L2]!\n\nCosto: 60₭',
    'recipe',
    'confirmation',
  ],
  [
    'La tua idea si materializza... hai creato la ricetta La zuppa! Hai consumato 60₭.',
    'recipe',
    'outcome',
  ],
];

// The recipe picker's filter menus (`Filtra livello 🔍`), edits of the picker, for a player of
// each ladder: the categories (the two ladders not theirs, the craftable), then a category's
// filters, with a page line or not. Their buttons as the bot shows them; the places invented.
const LADDERS = ['Il Bene 😇', 'Il Male 👿', 'Il Neutrale 👤'];
const CRAFTABLE = 'Creabili [L2] ⚒️';
const FILTER_MENUS: { ladder: string; text: string; buttons: string[][] }[] = LADDERS.flatMap(
  (ladder) => {
    const others = LADDERS.filter((l) => l !== ladder);
    const filters = (category: string): string[][] =>
      category === CRAFTABLE
        ? [['[L1] ⚒️', '[L2] ⚒️'], ['⬅️ Indietro']]
        : [
            ['Il Bosco Inventato ⛅️ [B1]', 'La Palude Finta 🐸 [B2]'],
            ['◀️', '▶️'],
            ['⬅️ Indietro'],
          ];
    return [
      {
        ladder,
        text: 'Filtra ingredienti\n\nScegli una categoria:',
        buttons: [others, [CRAFTABLE], ['⬅️ Indietro']],
      },
      ...[...others, CRAFTABLE].flatMap((category) => [
        { ladder, text: `${category}\n\nScegli un filtro:`, buttons: filters(category) },
        {
          ladder,
          text: `${category}\n\nScegli un filtro:\nPagina 2/3`,
          buttons: filters(category),
        },
      ]),
    ];
  }
);

describe('a step of a generator’s flow (#27)', () => {
  it('reads the recipe picker’s filter menus as its picker, for a player of each ladder', () => {
    expect(FILTER_MENUS).toHaveLength(21);
    for (const m of FILTER_MENUS)
      expect(generatorStepOf(m), `${m.ladder}: ${m.text}`).toMatchObject({
        flow: 'recipe',
        flows: ['recipe'],
        step: 'picker',
        ends: false,
      });
    // Any category so labelled, not the three ladders alone.
    expect(generatorStepOf('Il Caos 🌀\n\nScegli un filtro:')).toMatchObject({ step: 'picker' });
    // Nothing that only resembles them.
    for (const text of [
      'Scegli un filtro:',
      'Scegli una categoria:',
      'Filtra ingredienti',
      'Il Bene\n\nScegli un filtro:',
      'il bene 😇\n\nScegli un filtro:',
      'Il Bene 😇\nScegli un filtro:',
      'Il Bene 😇\n\nScegli un filtro:\nPagina 2',
      'Il Bene 😇\n\nScegli un filtro: la stagione',
      'Una riga\nIl Bene 😇\n\nScegli un filtro:',
      'Filtra ingredienti\n\nScegli una categoria:\nPagina 1/2',
    ])
      expect(generatorStepOf(text), text).toBeUndefined();
  });

  it('reads every template of every flow: its flow, its step, whether it ends it', () => {
    for (const [text, flow, step] of STEPS) {
      const s = generatorStepOf(text);
      expect(s, text).toMatchObject({ flow, step });
      expect(s?.ends, text).toBe(step === 'refusal' || step === 'cancel' || step === 'outcome');
      expect(s?.outcome, text).toBe(step === 'outcome');
      // The flows it may be of: its own, those that share it, or every flow.
      if (flow !== null) expect(s?.flows).toEqual([flow]);
    }
    expect(generatorStepOf('Operazione annullata.')?.flows).toEqual([]);
    expect(generatorStepOf(`${PICKER}\nPagina 1/3`)?.flows).toEqual(['item', 'story']);
    // A message of its own, or its text.
    expect(generatorStepOf({ text: ' Inserisci la descrizione della ricetta. ' })).toMatchObject({
      flow: 'recipe',
      step: 'prompt',
    });
  });

  it('reads a text whose accents are combining marks, as `lo script`’s confirmation writes it', () => {
    const nfd =
      "Stai per rendere usabile l'oggetto una pigna. Questa operazione non pu\u006f\u0300 essere annullata e lo script non potr\u0061\u0300 piu\u0300 essere modificato. Sei sicuro?";
    expect(nfd).not.toBe(nfd.normalize('NFC'));
    expect(generatorStepOf(nfd)).toMatchObject({ flow: 'utility', step: 'confirmation' });
  });

  it('is none for what is no step of a flow', () => {
    for (const text of [
      'Hai ottenuto un sasso [B1]!',
      'Inserisci il nome',
      'Riprova fra 4 minuti.',
      `${MADE}qualcosa`,
      '',
    ])
      expect(generatorStepOf(text), text).toBeUndefined();
  });

  it('tells the eight commands, bare or to the bot, and none else', () => {
    for (const [kind, command] of Object.entries(FLOW_COMMANDS)) {
      expect(flowCommandOf(command)).toBe(kind);
      expect(flowCommandOf(`${command}@LoreGameBot`)).toBe(kind);
      expect(flowCommandOf(`${command.toUpperCase()} qualcosa`)).toBe(kind);
    }
    expect(flowCommandOf('/generaoggetto@AltroBot')).toBeUndefined();
    expect(flowCommandOf('/generaoggettoo')).toBeUndefined();
    expect(flowCommandOf('/generapizza')).toBeUndefined();
    expect(flowCommandOf('generaoggetto')).toBeUndefined();
  });
});

describe('a confirmation whose question comes after any white space', () => {
  const use =
    ' Questa operazione non può essere annullata e lo script non potrà più essere modificato.';
  it.each([
    ["l'oggetto la torta rossa per la stagione Casa Prova 🏢 [B6].", 'generare', 'la torta rossa'],
    ["l'oggetto la torta. Rossa.", 'generare', 'la torta. Rossa'],
    ["l'oggetto la torta\nrossa.", 'generare', 'la torta\nrossa'],
    ['il guardiano Gino 🐸.', 'generare', 'Gino 🐸'],
    ['la stagione Casa Prova 🏢.', 'generare', 'Casa Prova 🏢'],
    ['una nuova storia che recita: "Piove.\n\nE poi?".', 'generare', null],
    ['una storia per la stagione Casa Prova 🏢 [B6] che recita: "Piove.".', 'aggiungere', null],
    [`l'oggetto pane. E sale.${use}`, 'rendere usabile', 'pane. E sale'],
    [
      "l'equipaggiamento una spada. L'assemblaggio consuma il generatore e 1.050₭.",
      'assemblare',
      'una spada',
    ],
    ["l'equipaggiamento una spada [B2] dal tuo inventario.", 'duplicare', 'una spada [B2]'],
  ])('reads %s alike', (what, verb, name) => {
    const said = `Stai per ${verb} ${what}`;
    const before = parseGenerationAsked(`${said} Sei sicuro?`);
    expect(before).toMatchObject({ name });
    for (const space of ['\n\n', '\n', ' \n \n', '\u00a0'])
      expect(parseGenerationAsked(`${said}${space}Sei sicuro?`)).toEqual(before);
    expect(generatorStepOf(`${said}\n\nSei sicuro?`)?.step).toBe('confirmation');
  });

  it('keeps what each names: a story’s text and place, what an item holds, a cost', () => {
    expect(
      parseGenerationAsked(
        'Stai per aggiungere una storia per la stagione Casa Prova 🏢 [B6] che recita: "Piove.\n\nE poi?".\n\nSei sicuro?'
      )
    ).toMatchObject({ text: 'Piove.\n\nE poi?', code: 'B6' });
    expect(
      parseGenerationAsked(
        `Stai per rendere usabile l'oggetto pane.\n\n${use.trim()}\n\nSei sicuro?`
      )
    ).toMatchObject({ name: 'pane', what: 'lo script' });
    expect(
      parseGenerationAsked(
        "Stai per assemblare l'equipaggiamento una spada.\n\nL'assemblaggio consuma il generatore e 1.050₭.\n\nSei sicuro?"
      )
    ).toMatchObject({ name: 'una spada', cost: 1050 });
  });
});
