import { describe, expect, it } from 'vitest';
import {
  parseRecipeCreated,
  parseRecipeMade,
  parseRecipeNeeds,
  parseRecipePreview,
  parseRecipes,
  RECIPE_WAIT_MS,
  RecipeWatch,
} from './recipes.ts';

// Invented recipes and items; the bot's own words are the game's.
const HINT =
  'Scrivi /ricetta <nome ricetta> per vedere quali oggetti ti mancano per una certa ricetta!';

describe('the recipes', () => {
  it('reads a list: each recipe, its level, what it lacks or its [*]', () => {
    expect(
      parseRecipes(
        [
          '@bob, ecco le ricette a tua disposizione:',
          '- La zuppa del lunedì [L2] [manca 4]',
          '- Il ponte di cartone 🌉 [L1] [manca 0]',
          '- Il razzo a pedali [L1] [*]',
          '',
          HINT,
        ].join('\n')
      )
    ).toEqual({
      player: 'bob',
      recipes: [
        { name: 'La zuppa del lunedì', level: 2, lacking: 4, starred: false },
        { name: 'Il ponte di cartone 🌉', level: 1, lacking: 0, starred: false },
        { name: 'Il razzo a pedali', level: 1, lacking: null, starred: true },
      ],
    });
    expect(
      parseRecipes(
        [
          '@bob, ecco le ricette a tua disposizione:',
          'Nessuna ricetta creata finora.',
          '',
          HINT,
        ].join('\n')
      )
    ).toEqual({ player: 'bob', recipes: [] });
    expect(
      parseRecipes('@bob, ecco le ricette a tua disposizione:\n- una riga strana')
    ).toBeUndefined();
    expect(parseRecipes('Ciao')).toBeUndefined();
  });

  it('reads what a recipe lacks and what is held, a name over lines', () => {
    expect(
      parseRecipeNeeds(
        [
          '@bob, per fare la ricetta La zuppa del lunedì ti mancano:',
          '- un mestolo bucato 🥄 [B2] [usabile] x1',
          '- una rapa',
          'filosofica [L1] x1',
          '',
          'Mentre hai già:',
          '- una pentola senza fondo (2 - 4) [B1] x3',
        ].join('\n')
      )
    ).toEqual({
      player: 'bob',
      name: 'La zuppa del lunedì',
      lacking: [
        { item: 'un mestolo bucato 🥄', qty: 1, rarity: 'B2', tags: ['usabile'], level: null },
        { item: 'una rapa\nfilosofica', qty: 1, rarity: 'L1', tags: [], level: null },
      ],
      held: [
        {
          item: 'una pentola senza fondo',
          qty: 3,
          rarity: 'B1',
          tags: [],
          level: { low: 2, high: 4 },
        },
      ],
    });
    // Nothing held; a name that looks like a rarity and tags, to the last.
    expect(
      parseRecipeNeeds('@bob, per fare la ricetta X ti mancano:\n- un finto [Y] [scherzo] [B2] x1')
    ).toMatchObject({ held: [], lacking: [{ item: 'un finto [Y] [scherzo]', rarity: 'B2' }] });
    expect(
      parseRecipeNeeds('@bob, per fare la ricetta X ti mancano:\n- non finito')
    ).toBeUndefined();
    expect(parseRecipeNeeds('@bob, per fare la ricetta X ti mancano:')).toBeUndefined();
    expect(parseRecipeNeeds('Ricetta non trovata!')).toBeUndefined();
    expect(
      parseRecipeNeeds(
        '@bob, per fare la ricetta X ti mancano:\n- a [B1] x1\n\nMentre hai già:\n- b [B1] x1\n\nMentre hai già:\n- c [B1] x1'
      )
    ).toBeUndefined();
    expect(
      parseRecipeNeeds(
        '@bob, per fare la ricetta X ti mancano:\n- a [B1] x1\n\nMentre hai già:\n- b'
      )
    ).toBeUndefined();
  });

  it('reads a recipe made: what it took and gave; not a recipe being created', () => {
    const MADE = [
      '@bob, prendi in mano:',
      '- una pentola senza fondo [B1] x1',
      '- un mestolo bucato 🥄 [B2] x2',
      '',
      'e mescoli piano.',
      '',
      'Ottieni: Il brodo cosmico 🍲 [L1]!',
    ].join('\n');
    expect(parseRecipeMade(MADE)).toEqual({
      player: 'bob',
      used: [
        { item: 'una pentola senza fondo', qty: 1, rarity: 'B1', tags: [], level: null },
        { item: 'un mestolo bucato 🥄', qty: 2, rarity: 'B2', tags: [], level: null },
      ],
      made: { item: 'Il brodo cosmico 🍲', qty: 1, rarity: 'L1', tags: [], level: null },
      // Its story, between what it took and what it gave, as written (#22).
      story: 'e mescoli piano.',
    });
    // A story of several paragraphs, kept whole.
    expect(
      parseRecipeMade(MADE.replace('e mescoli piano.', 'e mescoli piano.\n\nPoi aspetti.'))?.story
    ).toBe('e mescoli piano.\n\nPoi aspetti.');
    // A recipe being made (/generaricetta) previews the same after its command, with a cost.
    expect(
      parseRecipeMade(
        `/ricetta Il brodo\n\n${MADE.replace('Ottieni: ', 'Ottieni: 1x ')}\n\nCosto: 60₭`
      )
    ).toBeUndefined();
    expect(parseRecipeMade(MADE.replace('- una pentola', 'una pentola'))).toBeUndefined();
    expect(parseRecipeMade('@bob, prendi in mano:\n\nOttieni: un sasso [B1]!')).toBeUndefined();
  });
});

describe('a recipe being created (/generaricetta, #24)', () => {
  const PREVIEW = [
    '/ricetta La zuppa 🍲',
    '',
    '@bob, prendi in mano:',
    '- una pentola [B1] x1',
    '- un mestolo bucato 🥄 [B2] x2',
    '- una rapa [B1] x1',
    '',
    'e mescoli piano, finché il mestolo non si scioglie.',
    '',
    'Ottieni: 1x Il brodo cosmico 🍲 [L2]!',
    '',
    'Costo: 60₭',
  ].join('\n');
  const DONE =
    'La tua idea si materializza... hai creato la ricetta La zuppa 🍲! Hai consumato 60₭.';

  it('reads the preview: its name, author, ingredients, product, story and cost', () => {
    expect(parseRecipePreview(PREVIEW)).toEqual({
      name: 'La zuppa 🍲',
      player: 'bob',
      used: [
        { item: 'una pentola', qty: 1, rarity: 'B1', tags: [], level: null },
        { item: 'un mestolo bucato 🥄', qty: 2, rarity: 'B2', tags: [], level: null },
        { item: 'una rapa', qty: 1, rarity: 'B1', tags: [], level: null },
      ],
      made: { item: 'Il brodo cosmico 🍲', qty: 1, rarity: 'L2', tags: [], level: null },
      story: 'e mescoli piano, finché il mestolo non si scioglie.',
      cost: 60,
    });
    expect(parseRecipePreview(PREVIEW.replace('Costo: 60₭', 'Costo: 1.000 ₭'))?.cost).toBe(1000);
    // A recipe made is no preview, nor a preview without its cost or its /ricetta line.
    expect(parseRecipePreview(PREVIEW.split('\n').slice(2, -2).join('\n'))).toBeUndefined();
    expect(parseRecipePreview(PREVIEW.replace('Costo: 60₭', 'Ciao'))).toBeUndefined();
    expect(parseRecipePreview(PREVIEW.replace('/ricetta La zuppa 🍲', 'La zuppa'))).toBeUndefined();
    expect(parseRecipePreview(PREVIEW.replace('Ottieni: 1x', 'Ricevi'))).toBeUndefined();
    // Any text may follow its cost, which is left out.
    const after =
      "\n\n⚠️ Questo oggetto diventerà un requisito d'accesso per la stagione Casa Prova 🎈 [M11]!";
    for (const more of [after, `${after}\n\nCosto: 5₭`, '\nE poi basta.'])
      expect(parseRecipePreview(PREVIEW + more)).toEqual(parseRecipePreview(PREVIEW));
    const priced = PREVIEW.replace('e mescoli piano', 'Costo: 7₭\n\ne mescoli piano');
    expect(parseRecipePreview(priced + after)).toMatchObject({ cost: 60 });
    // Its outcome: the name and cost.
    expect(parseRecipeCreated(DONE)).toEqual({ name: 'La zuppa 🍲', cost: 60 });
    expect(parseRecipeCreated('Devi avere almeno 60 ₭!')).toBeUndefined();
  });

  it('creates a recipe at its outcome, from its preview’s last version', () => {
    const w = new RecipeWatch();
    const chat = '-1001';
    expect(w.preview({ chat, text: 'Operazione annullata.' }, 0)).toBe(false);
    expect(w.preview({ chat, text: PREVIEW.replace('una rapa', 'una carota') }, 0)).toBe(true);
    // Edited while its buttons are pressed: the last version counts.
    expect(w.preview({ chat, text: PREVIEW }, 1_000)).toBe(true);
    // Another chat's outcome, or another cost: not this one.
    expect(w.created({ chat: '-2002', text: DONE }, 2_000)).toBeUndefined();
    expect(w.created({ chat, text: DONE.replace('60₭', '100₭') }, 2_000)).toBeUndefined();
    expect(w.created({ chat, text: 'Hai ottenuto un sasso [B1]!' }, 2_000)).toBeUndefined();
    expect(w.created({ chat, text: DONE }, 3_000)).toMatchObject({
      name: 'La zuppa 🍲',
      player: 'bob',
      used: [{ item: 'una pentola' }, { item: 'un mestolo bucato 🥄' }, { item: 'una rapa' }],
    });
    // Created once.
    expect(w.created({ chat, text: DONE }, 4_000)).toBeUndefined();
    // A preview refused or cancelled: forgotten after the wait.
    w.preview({ chat, text: PREVIEW }, 10_000);
    expect(w.created({ chat, text: DONE }, 10_000 + RECIPE_WAIT_MS + 1)).toBeUndefined();
  });
});
