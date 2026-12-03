import { describe, expect, it } from 'vitest';
import {
  GENERATION_WAIT_MS,
  GenerationWatch,
  parseBox,
  parseGenerated,
  parseGenerationAsked,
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
    ).toMatchObject({ kind: 'utility', name: 'una pigna' });
    expect(
      parseGenerationAsked(
        "Stai per assemblare l'equipaggiamento un mestolo. L'assemblaggio consuma il generatore e 1.500₭. Sei sicuro?"
      )
    ).toEqual({ kind: 'equipment', name: 'un mestolo', text: null, code: null, cost: 1500 });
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
      }
    );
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
    // Another chat's, or none waiting: no one's.
    expect(w.answer({ chat: 'h', text: `${MADE}una pigna [B1]!` }, T + 5)).toBeUndefined();
    expect(w.answer({ chat: 'g', text: 'Ciao' }, T + 5)).toBeUndefined();
    // A confirmation left too long is forgotten.
    expect(
      w.answer({ chat: 'g', text: `${MADE}una pigna [B1]!` }, T + GENERATION_WAIT_MS + 1)
    ).toBeUndefined();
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
    expect(w.answer({ chat: 'g', text: `${MADE}una nuova storia [B1]!` }, T + 5)).toBeUndefined();
    expect(w.answer({ chat: 'h', text: `${MADE}una nuova storia [B1]!` }, T + 5)).toMatchObject({
      text: 'Altrove.',
    });
    const use = (name: string) => `Stai per rendere usabile l'oggetto ${name}. Lo script …`;
    w.asked({ chat: 'g', text: use('una pigna') }, bob, T);
    w.asked({ chat: 'g', text: use('un sasso') }, bob, T + 1);
    expect(
      w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 2)
    ).toMatchObject({ name: 'un sasso' });
    expect(w.answer({ chat: 'g', text: 'Oggetto reso usabile con successo!' }, T + 3)).toBe(
      undefined
    );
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
