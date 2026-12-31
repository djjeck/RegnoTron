import { describe, expect, it } from 'vitest';
import { authorshipOf, type Candidate, type Claim, claimsOf } from './claims.ts';
import { type NextOutcome, parseGenerated, type Waiting } from './generators.ts';

// Invented players and items.
const T = 1_000_000;
const player = (name: string, more: Partial<Candidate> = {}): Candidate => ({
  key: name,
  player: name,
  owner: false,
  unread: null,
  typed: [],
  busy: true,
  ...more,
});
const unread = (text: string, more: object = {}) => ({
  unread: { message: '5', text, t: T - 60_000, reply: true, ...more },
});
const item = (name: string) => ({ kind: 'item' as const, name });
const story = { kind: 'story' as const, name: null };

describe('whose an outcome no confirmation waits for is', () => {
  it('is told by the name its unread answer gives, never a part of a longer one', () => {
    const bob = player('bob', unread("Vuoi fare l'oggetto la torta rossa?"));
    const erin = player('erin');
    expect(claimsOf([bob, erin], item('la torta rossa'), T)?.one).toMatchObject({
      player: 'bob',
      by: 'name',
    });
    // A part of a word names nothing: then the only one it could be, or none.
    expect(claimsOf([bob, erin], item('la torta ross'), T)?.among).toHaveLength(2);
    // They typed the longer name: the shorter is not theirs.
    const typed = { ...bob, typed: ['la torta rossa'] };
    expect(claimsOf([typed], item('la torta'), T)).toBeUndefined();
  });

  it('takes a name typed over one an answer gives, whatever its white space', () => {
    const bob = player('bob', unread('Vuoi fare la torta?'));
    const carol = player('carol', { ...unread('Vuoi?'), typed: ['ciao', 'la  torta'] });
    expect(claimsOf([bob, carol], item('la\ntorta'), T)?.one).toMatchObject({ player: 'carol' });
  });

  it('finds a blueprint by any part of its item’s name', () => {
    const bob = player('bob', { ...unread('Vuoi?'), typed: ['spada'] });
    const made = { kind: 'blueprint' as const, name: 'una spada di legno' };
    expect(claimsOf([bob], made, T)?.one).toMatchObject({ player: 'bob', by: 'only' });
    expect(claimsOf([{ ...bob, typed: ['scudo'] }], made, T)).toBeUndefined();
    // Equipment's confirmation says more after the name.
    const read = player('carol', { confirmed: 'una spada di legno [B2]' });
    expect(claimsOf([bob, read], { ...made, kind: 'equipment' }, T)?.one?.player).toBe('carol');
  });

  it('tells two proofs apart by the button alone, and one replying to nothing by no other flow', () => {
    const bob = player('bob', { ...unread('Vuoi?', { pressed: T - 500 }), typed: ['un sasso'] });
    const carol = player('carol', { ...unread('Vuoi?'), typed: ['un sasso'] });
    expect(claimsOf([bob, carol], item('un sasso'), T)?.one).toMatchObject({
      player: 'bob',
      pressed: true,
    });
    expect(claimsOf([bob, carol], item('un sasso'), T + 60_000)?.among).toHaveLength(2);
    const loose = player('dave', unread('Vuoi?', { reply: false }));
    expect(claimsOf([loose], story, T)?.one).toMatchObject({ player: 'dave', by: 'only' });
    expect(claimsOf([loose, player('erin', { busy: false })], story, T)?.among).toHaveLength(2);
    expect(claimsOf([player('erin')], story, T)).toBeUndefined();
  });
});

describe('an outcome a confirmation read waits for', () => {
  const next = (text: string, w: Partial<Waiting>, sure = true): NextOutcome => ({
    made: parseGenerated(
      `La tua idea si materializza... hai generato ${text}!`
    ) as NextOutcome['made'],
    waiting: {
      chat: 'c',
      message: '4',
      player: 'carol',
      owner: false,
      t: T - 60_000,
      kind: 'item',
      name: null,
      text: null,
      code: null,
      cost: 0,
      what: null,
      ...w,
    },
    sure,
  });
  const claim = (more: Partial<Claim> = {}): { one: Claim } => ({
    one: {
      key: 'bob',
      player: 'bob',
      owner: false,
      by: 'only',
      pressed: false,
      ...unread('Vuoi?'),
      ...more,
    },
  });
  const of = (n: NextOutcome, c: Parameters<typeof authorshipOf>[2], known = true, same = false) =>
    authorshipOf(n, known, c, () => same, T).by;
  const cake = next('un sasso [B1]', { name: 'un sasso' });
  const rain = next('una nuova storia [B1]', { kind: 'story' });

  it('is its own by name, unless an unread one proves as much', () => {
    expect(of(cake, undefined)).toBe('confirmation');
    expect(of(cake, claim())).toBe('confirmation');
    expect(of(cake, claim({ by: 'name' }))).toBe('none');
    expect(of(cake, claim({ by: 'name' }), true, true)).toBe('confirmation');
    expect(of(cake, claim({ by: 'name', pressed: true }))).toBe('claim');
    // A flow with nothing unread is no rival.
    expect(of(cake, claim({ by: 'name', unread: null }))).toBe('confirmation');
    const pressed = next('un sasso [B1]', { name: 'un sasso', pressed: T - 500 });
    expect(of(pressed, claim({ by: 'name' }))).toBe('confirmation');
    expect(of(pressed, claim({ by: 'name', pressed: true }))).toBe('none');
  });

  it('naming nothing, is of no one beside an unread one, unless a button or its words tell', () => {
    expect(of(rain, claim())).toBe('none');
    expect(of(rain, { among: [player('bob', unread('Vuoi?')), player('dave')] })).toBe('none');
    expect(of(rain, claim({ by: 'pressed', pressed: true }))).toBe('claim');
    expect(of(rain, claim(), true, true)).toBe('claim');
    expect(of(next('una nuova storia [B1]', { kind: 'story' }, false), claim())).toBe('claim');
    const pressed = next('una nuova storia [B1]', { kind: 'story', pressed: T - 500 });
    expect(of(pressed, claim())).toBe('confirmation');
    expect(of(pressed, claim({ by: 'pressed', pressed: true }))).toBe('none');
  });

  it('its player not known, is given one by a proof alone', () => {
    expect(of(cake, claim({ by: 'name', unread: null }), false)).toBe('claim');
    expect(of(cake, claim(), false)).toBe('confirmation');
  });
});
