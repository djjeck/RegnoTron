import { describe, expect, it } from 'vitest';
import { generatorStepOf } from './generators.ts';
import { type Refusal, refusalOf } from './refusals.ts';

describe('why the bot refuses a step of a flow', () => {
  const said: [string, Refusal][] = [
    ["Non possiedi l'oggetto!", { reason: 'item' }],
    ['Devi avere almeno 1.200 ₭!', { reason: 'coins', coins: 1200 }],
    ['Devi essere almeno di livello 7!', { reason: 'level', level: 7 }],
    ['Non sei registrato! Usa /start.', { reason: 'registered' }],
    ['Stai calmo maschio...', { reason: 'flood' }],
    [
      "La lunghezza del nome dev'essere superiore a 3 caratteri e inferiore a 200! Riprova.",
      { reason: 'length', min: 3, max: 200 },
    ],
    [
      "La lunghezza della storia dev'essere superiore a 50 caratteri e inferiore a 1000! Riprova.",
      { reason: 'length', min: 50, max: 1000 },
    ],
    [
      "La lunghezza della descrizione dev'essere tra 100 e 1000 caratteri! Riprova.",
      { reason: 'length', min: 100, max: 1000 },
    ],
    ['Non puoi usare emoji nel nome! Riprova.', { reason: 'emoji' }],
    ['Manda solo emoji! Riprova.', { reason: 'emoji' }],
    ["Manda un'immagine valida!", { reason: 'picture' }],
    ['Manda una foto o tocca "Salta immagine".', { reason: 'picture' }],
    ['Manda il file dello script in formato .ts o un file audio!', { reason: 'file' }],
    [
      'Il file supera la dimensione massima di caricamento di 20 MB! Riprova.',
      { reason: 'size', mb: 20 },
    ],
    ['Errore durante la compilazione dello script, riprova: boh', { reason: 'script' }],
    ['Puoi generare una nuova stagione solo da [B7]!', { reason: 'season', place: 'B7' }],
    ['Non puoi generare oggetti in questa stagione!', { reason: 'season' }],
    ['Non puoi generare una stagione per questa fazione!', { reason: 'faction' }],
    ["L'oggetto esiste già!", { reason: 'exists' }],
    [
      'Troppi oggetti trovati con quel nome (gemma)\n  - una gemma (4 - 9) [B1] [equipaggiabile 🗡]\n  - una gemma\nrossa [B2]\n  - boh',
      {
        reason: 'several',
        query: 'gemma',
        items: [
          { item: 'una gemma', rarity: 'B1' },
          { item: 'una gemma\nrossa', rarity: 'B2' },
        ],
      },
    ],
    [
      'Non è stato trovato nessun oggetto non usabile con questo nome. Riprova.',
      { reason: 'unknown' },
    ],
    ['Non hai nessun oggetto con questo nome nel tuo inventario. Riprova.', { reason: 'unknown' }],
    ["L'oggetto non è equipaggiabile! Riprova.", { reason: 'equippable' }],
    ['Usa i bottoni qui sopra per selezionare gli ingredienti.', { reason: 'buttons' }],
    ['Manda il nome della ricetta!', { reason: 'text' }],
  ];

  it.each(said)('%s', (text, refusal) => {
    expect(refusalOf(text)).toEqual(refusal);
    expect(['refusal', 'retry']).toContain(generatorStepOf(text)?.step);
  });

  it('is of no kind known for other words', () => {
    expect(refusalOf('Boh.')).toEqual({ reason: 'other' });
  });
});
