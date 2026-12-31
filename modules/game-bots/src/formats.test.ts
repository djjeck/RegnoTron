import { describe, expect, it } from 'vitest';
import { isKnownFormat } from '#src/formats.ts';

describe('a format the parser reads', () => {
  it('is known whatever it answers', () => {
    for (const text of [
      "L'oggetto esiste già!",
      "Stai per generare l'oggetto una pigna. Sei sicuro?",
      'Accumulo non ancora sufficiente!\n\nIl tuo accumulo: 3/20',
      'Hai inviato 2x un sasso [B1] a bob!',
      'bob, apri lo scatolone 📦 e trovi:\n> un mestolo [M4]',
      'Seleziona ingredienti per la ricetta\nPagina 1/2',
      '🎉 Congratulazioni, hai raggiunto il livello 4! 🎉\nOttieni:\n> un sasso [B1]',
    ])
      expect.soft(isKnownFormat({ text }), text).toBe(true);
  });

  it('is not one of words never seen', () => {
    for (const text of ['', 'Ciao!', 'Oggi non mi va!\nTorna domani.', 'TypeError: x is undefined'])
      expect.soft(isKnownFormat({ text }), text).toBe(false);
  });
});
