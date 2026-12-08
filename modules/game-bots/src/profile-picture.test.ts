import { describe, expect, it } from 'vitest';
import { type MediaEntry } from '#src/media.ts';
import {
  laterPicture,
  type Picture,
  profilePictureView,
  withProfileMedia,
  withProfileSeen,
} from '#src/profile-picture.ts';

// Invented players and messages.
const T = Date.parse('2026-12-08T10:00:00Z');
const MIN = 60_000;
const iso = (t: number): string => new Date(t).toISOString();
const GROUP = '-1001';
/** A picture fetched from the profile `message`, said at `t`. */
const image = (n: number, message: string, t: number): MediaEntry => ({
  id: `sha256:${String(n).repeat(64)}`,
  kind: 'image',
  mime: 'image/jpeg',
  source: { chat: GROUP, message, via: 'profile', at: iso(t) },
});
const at = (message: string) => ({ chat: GROUP, message });

describe('a player’s profile picture', () => {
  it('is the picture each profile shows, once fetched, and none as of one without', () => {
    // Seen with a picture: not fetched yet, none held.
    let p: Picture = withProfileSeen(null, iso(T), true, at('10'));
    expect(p).toEqual({
      seen: iso(T),
      shown: true,
      message: { chat: GROUP, message: '10', at: iso(T) },
      current: null,
      as_of: null,
      media: [],
    });
    // Fetched: the picture as of then.
    p = withProfileMedia(p, image(1, '10', T));
    expect(p).toMatchObject({
      current: image(1, '10', T),
      as_of: iso(T),
      media: [image(1, '10', T)],
    });
    // Seen again, the same: one picture, seen later.
    p = withProfileSeen(p, iso(T + MIN), true, at('11'));
    expect(p).toMatchObject({ seen: iso(T + MIN), as_of: iso(T) });
    p = withProfileMedia(p, image(1, '11', T + MIN));
    expect(p).toMatchObject({ current: image(1, '11', T + MIN), as_of: iso(T + MIN) });
    expect(p?.media).toEqual([image(1, '10', T)]);
    // Without one: none, as of then; the pictures kept.
    p = withProfileSeen(p, iso(T + 2 * MIN), false, at('12'));
    expect(p).toMatchObject({
      seen: iso(T + 2 * MIN),
      shown: false,
      message: null,
      current: null,
      as_of: iso(T + 2 * MIN),
    });
    expect(p?.media).toHaveLength(1);
    // A picture fetched late, of a profile before that one: kept, not current.
    const late = withProfileMedia(p, image(2, '9', T - MIN));
    expect(late).toMatchObject({ current: null, as_of: iso(T + 2 * MIN) });
    expect(late?.media).toEqual([image(2, '9', T - MIN), image(1, '10', T)]);
    // The same picture of the same message again: nothing changes.
    expect(withProfileMedia(late, image(2, '9', T - MIN))).toBe(late);
    // A profile told late, older than the latest: it changes nothing seen.
    expect(withProfileSeen(p, iso(T), true, at('10'))).toBe(p);
    expect(withProfileSeen(p, iso(T), false, null)).toBe(p);
  });

  it('is none as of a first profile without one, and kept without a message id', () => {
    expect(withProfileSeen(null, iso(T), false, null)).toEqual({
      seen: iso(T),
      shown: false,
      message: null,
      current: null,
      as_of: iso(T),
      media: [],
    });
    expect(withProfileSeen(null, iso(T), true, null)).toMatchObject({ shown: true, message: null });
  });

  it('is made from a picture alone (a rebuild’s)', () => {
    expect(withProfileMedia(null, image(3, '20', T))).toEqual({
      seen: iso(T),
      shown: true,
      message: null,
      current: image(3, '20', T),
      as_of: iso(T),
      media: [image(3, '20', T)],
    });
  });

  it('is, of two records of one player, the one seen later', () => {
    const early = withProfileSeen(null, iso(T), false, null);
    const late = withProfileSeen(null, iso(T + MIN), true, at('5'));
    expect(laterPicture(early, late)).toBe(late);
    expect(laterPicture(late, early)).toBe(late);
    expect(laterPicture(null, early)).toBe(early);
    expect(laterPicture(early, null)).toBe(early);
  });

  it('reads as its picture, when last seen so, and the latest profile', () => {
    expect(profilePictureView({ id: '2000' }, null)).toBeNull();
    const p = withProfileMedia(withProfileSeen(null, iso(T), true, at('10')), image(1, '10', T));
    expect(profilePictureView({ id: '2000' }, p)).toEqual({
      player: { id: '2000' },
      picture: image(1, '10', T),
      as_of: iso(T),
      seen: iso(T),
      shown: true,
      media: [image(1, '10', T)],
    });
  });
});
