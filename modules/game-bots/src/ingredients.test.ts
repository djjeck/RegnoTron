import { describe, expect, it } from 'vitest';
import { generatorStepOf } from './generators.ts';
import {
  filteredBy,
  isPickerAgain,
  parsePicker,
  parsePickerPage,
  PickerWatch,
} from './ingredients.ts';

// Invented items; the bot's own words are the game's.
const HEAD = 'Seleziona ingredienti per la ricetta';
const CONTROLS = [
  ['◀️', '▶️'],
  ['Filtra livello 🔍', 'Resetta filtri 🔄'],
  ['Conferma ingredienti ✅'],
  ['Annulla ❌'],
];
const page = (...lines: string[]): string => [HEAD, ...lines, '', 'Pagina 1/4'].join('\n');
const bare = (item: string, rarity = '') => ({ item, rarity, tags: null });

describe('the ingredient picker’s items', () => {
  it('reads each item button, selected or not, and no control', () => {
    expect(
      parsePicker(page('Filtro attivo: Nessuno', 'Selezionati: 0/7 (minimo 3)'), [
        ['▫️ una pigna 🌲'],
        ['✅ un vaso ✅ ▫️ [blu] 🔍'],
        ['▫ un mestolo (2 - 6)'],
        ['▫️ un sasso [B2] [usabile]'],
        ['▫️ una pigna 🌲'],
        ...CONTROLS,
        ['🔒', '🔒'],
        ['▫️ '],
      ])
    ).toEqual([
      bare('una pigna 🌲'),
      bare('un vaso ✅ ▫️ [blu] 🔍'),
      bare('un mestolo'),
      { item: 'un sasso', rarity: 'B2', tags: ['usabile'] },
    ]);
  });

  it('reads the picker shown anew under what a name typed did', () => {
    const picker = [
      HEAD,
      'Usa i bottoni o scrivi il nome di un oggetto per selezionarlo.',
      'Filtro attivo: Nessuno',
      'Selezionati: 1/7 (minimo 3)',
      '',
      'Ingredienti selezionati (per tier):',
      '▫️ la torta rossa [M10] [usabile]',
      '⚠️ Limite massimo di oggetti [L2] raggiunto',
      '',
      'Pagina 1/21',
    ].join('\n');
    const cake = { item: 'la torta rossa', rarity: 'M10', tags: ['usabile'] };
    expect(isPickerAgain(picker)).toBe(false);
    for (const said of [
      'Oggetto non trovato!',
      'Aggiunto la torta rossa [M10] [usabile] (2/7).',
      'Aggiunto la torta\nrossa [M10] (2/7).',
      'Troppi oggetti trovati con quel nome (la torta):',
    ]) {
      const text = `${said}\n\n${picker}`;
      expect(parsePicker(text, [['▫️ un sasso [B2]']])).toEqual([
        cake,
        { item: 'un sasso', rarity: 'B2', tags: [] },
      ]);
      expect(generatorStepOf(text)).toMatchObject({ flow: 'recipe', step: 'picker' });
      expect(isPickerAgain(text)).toBe(true);
    }
    expect(parsePicker(`Oggetto non trovato!\n\n${HEAD}`)).toBeUndefined();
  });

  it('never reads a cut label, and takes its whole name from the text once selected', () => {
    const long = 'una scala che sale... e poi scende e poi risale fino al tetto della casa';
    const buttons = [['✅ una scala che sale... e poi sc...'], ['▫️ una corda [B1] [usa...']];
    expect(parsePicker(page('Selezionati: 0/7 (minimo 3)'), buttons)).toEqual([]);
    const text = page(
      'Selezionati: 2/7 (minimo 3)',
      '',
      'Ingredienti selezionati (per tier):',
      `▫️ ${long} [L2] [usabile]`,
      '▫️ una lettera',
      'di due righe [M1]',
      '⚠️ Limite massimo di oggetti [L2] raggiunto'
    );
    const selected = [
      { item: long, rarity: 'L2', tags: ['usabile'] },
      { item: 'una lettera\ndi due righe', rarity: 'M1', tags: [] },
    ];
    expect(parsePicker(text, buttons)).toEqual(selected);
    // An export: no buttons.
    expect(parsePicker(text)).toEqual(selected);
  });

  it('reads no selected line that does not end in its rarity', () => {
    expect(
      parsePicker(
        page(
          'Ingredienti selezionati (per tier):',
          '▫️ una cosa a metà',
          '▫️ una pigna [B1]',
          '▫️ un altro'
        )
      )
    ).toEqual([{ item: 'una pigna', rarity: 'B1', tags: [] }]);
  });

  it('takes the rarity of a filter that names one code, for the buttons alone', () => {
    const items = (filter: string) =>
      parsePicker(
        page(
          `Filtro attivo: ${filter}`,
          'Ingredienti selezionati (per tier):',
          '▫️ un sasso [B2]',
          ''
        ),
        [['▫️ una pigna'], ['▫️ un sasso']]
      );
    const sasso = { item: 'un sasso', rarity: 'B2', tags: [] };
    expect(items('Il Bosco Inventato ⛅️ [M2]')).toEqual([sasso, bare('una pigna', 'M2')]);
    expect(items('[L1] ⚒️')).toEqual([sasso, bare('una pigna', 'L1')]);
    for (const none of ['Nessuno', 'Il Male 👿', '[M1] o [M2]', '[boh]'])
      expect(items(none)).toEqual([sasso, bare('una pigna')]);
  });

  it('is no other text: the filter menus, the picker confirmed', () => {
    for (const text of [
      'Filtra ingredienti\n\nScegli una categoria:',
      'Il Male 👿\n\nScegli un filtro:\nPagina 1/2',
      'Ingredienti confermati (3/7).',
    ])
      expect(parsePicker(text, [['▫️ una pigna']])).toBeUndefined();
  });
});

describe('a page of the ingredient picker', () => {
  const text = (...lines: string[]): string => [HEAD, ...lines].join('\n');
  const FULL = ['Filtro attivo: Nessuno', 'Selezionati: 0/7 (minimo 3)', '', 'Pagina 2/21'];

  it('says which it is, its filter, how many are selected, and what its buttons cut', () => {
    const buttons = [
      ['▫️ una pigna 🌲 [B1]'],
      ['▫️ una scala che sale e poi ...'],
      ['▫️ una corda [B1] [usa...'],
      // A cut through an emoji; a label not read is given whole; an empty one not at all.
      ['▫️ una barca \uD83C...'],
      ['▫️ '],
      ...CONTROLS,
    ];
    expect(parsePickerPage(text(...FULL), buttons)).toEqual({
      number: 2,
      of: 21,
      filter: 'Nessuno',
      selected: 0,
      cut: ['una scala che sale e poi ', 'una corda [B1] [usa', 'una barca '],
    });
    const again = `Aggiunto un sasso\nPagina 9/9 [B1] (1/7).\n\n${text(
      'Filtro attivo: Il Bosco Inventato ⛅️ [M2]',
      'Selezionati: 1/7 (minimo 3)',
      '',
      'Ingredienti selezionati (per tier):',
      '▫️ un sasso [B1]',
      '⚠️ Limite massimo di oggetti [L2] raggiunto',
      '',
      'Pagina 1/1'
    )}`;
    expect(parsePickerPage(again, [])).toMatchObject({ number: 1, of: 1, selected: 1, cut: [] });
  });

  it('is the only one where no line says which, and no button turns it', () => {
    const limbo = text(
      'Usa i bottoni o scrivi il nome di un oggetto per selezionarlo.',
      'Filtro attivo: Il Limbo Prova 1.0.1 🕚 [N3]',
      'Selezionati: 0/7 (minimo 3)',
      '⚠️ Limite massimo di oggetti [L2] raggiunto'
    );
    const rest = [['Filtra livello 🔍', 'Resetta filtri 🔄'], ['Annulla ❌']];
    const cake = ['▫️ la torta rossa [N3]'];
    expect(parsePickerPage(limbo, [cake, ...rest])).toEqual({
      number: 1,
      of: 1,
      filter: 'Il Limbo Prova 1.0.1 🕚 [N3]',
      selected: 0,
      cut: [],
    });
    // A lock in an item's name turns nothing.
    expect(parsePickerPage(limbo, [['▫️ 🔒 [N3]'], ...rest])).toMatchObject({ of: 1 });
    for (const turner of ['◀️', '▶️', '🔒', '▶'])
      expect(parsePickerPage(limbo, [cake, [turner], ...rest])).toBeUndefined();
    // No item, or its buttons not known.
    expect(parsePickerPage(limbo, rest)).toBeUndefined();
    expect(parsePickerPage(limbo, [['▫️ '], ...rest])).toBeUndefined();
    expect(parsePickerPage(limbo)).toBeUndefined();
  });

  it('is none where any of it is not told', () => {
    expect(parsePickerPage(text(...FULL))).toBeUndefined();
    expect(parsePickerPage('Ciao', [])).toBeUndefined();
    for (const i of [0, 1, 3])
      expect(parsePickerPage(text(...FULL.filter((_, j) => j !== i)), [])).toBeUndefined();
    expect(parsePickerPage(text(...FULL.slice(0, 3), 'Pagina 3/2'), [])).toBeUndefined();
  });

  it('is under a filter that names one rarity, none, or neither', () => {
    expect(filteredBy('Nessuno')).toBeNull();
    expect(filteredBy('Il Bosco Inventato ⛅️ [M2]')).toBe('M2');
    expect(filteredBy('Il Male 👿')).toBeUndefined();
    expect(filteredBy('[M1] o [M2]')).toBeUndefined();
  });
});

describe('what a picker told already', () => {
  it('has a page with nothing selected told once for each filter, and again once it changed', () => {
    const w = new PickerWatch();
    const at = (number: number, o: object = {}) => ({
      number,
      of: 2,
      filter: 'Nessuno',
      selected: 0,
      cut: [],
      ...o,
    });
    const [a, b] = [[bare('una pigna')], [bare('un sasso')]];
    expect(w.turned('c', '1', at(1), a)).toBe(true);
    expect(w.turned('c', '1', at(2), b)).toBe(true);
    expect(w.turned('c', '1', at(1), a)).toBe(false);
    expect(w.turned('c', '1', at(1, { filter: '[L1] ⚒️' }), a)).toBe(true);
    for (const no of [at(1, { selected: 1 }), at(1, { filter: 'Il Male 👿' }), undefined])
      expect(w.turned('c', '1', no, b)).toBe(false);
    expect(w.turned('c', undefined, at(1), b)).toBe(false);
    // Changed: the other page is told again too.
    expect(w.turned('c', '1', at(1), b)).toBe(true);
    expect(w.turned('c', '1', at(2), b)).toBe(true);
    expect(w.turned('c', '1', at(2, { of: 3 }), b)).toBe(true);
    expect(w.turned('c', '1', at(1, { of: 3 }), b)).toBe(true);
    for (let i = 2; i < 60; i++) w.turned('c', String(i), at(1), a);
    expect(w.turned('c', '1', at(1, { of: 3 }), b)).toBe(true);
  });

  it('gives an item once per message, and again told otherwise', () => {
    const w = new PickerWatch();
    const [a, b] = [bare('una pigna'), bare('un sasso')];
    expect(w.fresh('c', '1', [a, b])).toEqual([a, b]);
    expect(w.fresh('c', '1', [b, a])).toEqual([]);
    const told = { item: 'un sasso', rarity: 'B2', tags: [] };
    expect(w.fresh('c', '1', [a, told])).toEqual([told]);
    // Another message, or one without an id: news.
    expect(w.fresh('c', '2', [a])).toEqual([a]);
    expect(w.fresh('c', undefined, [a])).toEqual([a]);
    // The oldest is forgotten.
    for (let i = 3; i < 60; i++) w.fresh('c', String(i), [a]);
    expect(w.fresh('c', '1', [a])).toEqual([a]);
  });
});
