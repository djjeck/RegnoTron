import { describe, expect, it } from 'vitest';
import { generatorStepOf } from './generators.ts';
import { isPickerAgain, parsePicker, PickerWatch } from './ingredients.ts';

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

describe('what a picker told already', () => {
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
