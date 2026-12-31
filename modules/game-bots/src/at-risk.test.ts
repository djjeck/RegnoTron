import { describe, expect, it } from 'vitest';
import { A_DAY, type NotRead, RISK_WAIT_MS, RiskWatch, wordingOf } from './at-risk.ts';
import { shownOf } from './flows.ts';

// Invented wordings, players and items.
const T = Date.parse('2026-12-31T12:00:00Z');
const DAY = 24 * 60 * 60_000;
const said = (shown: string, t = T, flow: NotRead['flow'] = 'item'): NotRead => ({
  chat: '-1001',
  flow,
  shown,
  t,
});
const WORDS = ['pioggia', 'vento', 'neve', 'grandine', 'nebbia'];

describe('an answer not read, told the owner', () => {
  it('is one wording whatever it names', () => {
    const asks = (name: string, place: string) =>
      `Vuoi creare l'oggetto ${name} [M2] per la stagione ${place} 🏢 [B6]? Costa 1.050₭, @bob.`;
    expect(wordingOf(asks('la torta', 'Casa Prova'))).toBe(
      wordingOf(asks('un vaso blu', 'Il Bosco'))
    );
    const w = new RiskWatch();
    expect(w.notRead(said('Vuoi creare la torta per la stagione Casa Prova 🏢 [B6]?'))).toBe(true);
    expect(w.notRead(said('Vuoi creare un vaso per la stagione Il Bosco [B1]?'))).toBe(false);
    expect(w.notRead(said('Oggi non mi va!'))).toBe(true);
  });

  it('is told alone after its wait, or at an outcome with an author, once', () => {
    const w = new RiskWatch();
    w.notRead(said('Oggi non mi va!'));
    expect(w.due()).toBe(T + RISK_WAIT_MS);
    expect(w.tick(T + 1000)).toEqual([]);
    const [text] = w.tick(T + RISK_WAIT_MS);
    expect(text).toContain('“Oggi non mi va!”');
    expect(text).toContain('/generaoggetto');
    expect(w.due()).toBeUndefined();
    // Kept across a restart.
    const back = new RiskWatch(JSON.parse(JSON.stringify(w.kept())));
    expect(back.notRead(said('Oggi non mi va!', T + DAY))).toBe(false);
    back.notRead(said('Che bella giornata!'));
    const o = { chat: '-1001', t: T + 5 };
    expect(back.outcome({ ...o, kind: 'story' }, undefined, T + 5)).toEqual([]);
    expect(back.outcome({ ...o, kind: 'item' }, undefined, T + 5)).toHaveLength(1);
  });

  it('is quoted short, or said to have no text', () => {
    const w = new RiskWatch();
    w.notRead(said(`${'a'.repeat(300)}`));
    w.notRead(said('', T, null));
    const [long, none] = w.tick(T + RISK_WAIT_MS);
    expect(long).toContain(`“${'a'.repeat(200)}…”`);
    expect(none).toContain('a message without text');
  });

  it('is told a few times a day, the others counted in the next notice', () => {
    const w = new RiskWatch();
    for (const [i, word] of WORDS.entries()) w.notRead(said(`${word} oggi`, T + i));
    const at = T + RISK_WAIT_MS + WORDS.length;
    expect(w.tick(at)).toHaveLength(A_DAY);
    w.notRead(said('sole', at + DAY));
    const [next] = w.tick(at + DAY + RISK_WAIT_MS);
    expect(next).toContain('2 other wording(s)');
    // One not told may be, when it comes again.
    expect(w.notRead(said(`${WORDS[4] as string} oggi`, at + DAY))).toBe(true);
    expect(w.notRead(said(`${WORDS[0] as string} oggi`, at + DAY))).toBe(false);
  });
});

describe('a creation with no author, told the owner', () => {
  it('is told with the answer not read before it, in one notice', () => {
    const w = new RiskWatch();
    w.notRead(said('Vuoi?', T));
    const o = { chat: '-1001', kind: 'item' as const, t: T + 5000 };
    const lost = { id: '-1001/7', kind: 'item' as const, name: 'la torta' };
    const notices = w.outcome(o, lost, T + 5000);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/“la torta”, made in -1001 at 2026-12-31T12:00:05[^]*“Vuoi\?”/u);
    expect(w.due()).toBeUndefined();
    // Nothing waiting: the creation alone; a story is not named.
    const story = { id: '-1001/8', kind: 'story' as const, name: null };
    expect(w.outcome({ ...o, kind: 'story' }, story, T)[0]).toMatch(/for a story, made in/u);
    expect(w.outcome(o, undefined, T)).toEqual([]);
  });
});

describe('an answer without its player’s words', () => {
  it('leaves out what they typed, what is quoted, and what a story recites', () => {
    expect(shownOf('Vuoi la torta (buona) o la tortina?', ['la torta (buona)', 'la'], 'item')).toBe(
      'Vuoi … o la tortina?'
    );
    expect(shownOf('Dice «una cosa».\nVa bene?', ['ciao'], 'recipe')).toBe('Dice “…”.\nVa bene?');
    expect(shownOf('La storia: Piove da giorni. Va bene?', ['Nevica'], 'story')).toBe(
      'La storia: …'
    );
    expect(shownOf('Descrizione: un segreto', [], 'recipe')).toBe('Descrizione: …');
    expect(shownOf('Piove\nda giorni, va bene?', ['Piove da  giorni'], 'recipe')).toBe(
      '…, va bene?'
    );
  });
});
