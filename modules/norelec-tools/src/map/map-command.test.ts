import { type Answer, type CommandPhoto } from '@megabottron1999/core';
import { describe, expect, it } from 'vitest';
import { type MapPhoto } from '#src/map/service.ts';
import { mapCommand, NOT_YET } from './map-command.ts';

/** A map that remembers the file id it was given. */
/** A PNG's signature: bytes the type they say (MegaBotTron1999's D153). */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fakeMap(photo: MapPhoto | null = { key: 'k1', png: PNG }) {
  const uploads: [string, string][] = [];
  let current = photo ?? undefined;
  return {
    uploads,
    map: {
      photo: () => Promise.resolve(current),
      uploaded: (key: string, fileId: string) => {
        uploads.push([key, fileId]);
        if (current?.key === key) current = { ...current, fileId };
      },
    },
  };
}

/** An answer that records what is sent, refusing the photos `refuse` says. */
function answer(refuse: (photo: CommandPhoto) => boolean = () => false) {
  const sent: string[] = [];
  let n = 0;
  const a: Answer = {
    text: (text) => {
      sent.push(text);
      return Promise.resolve(undefined);
    },
    photo: (photo) => {
      sent.push(typeof photo === 'string' ? photo : `upload ${photo.mime}`);
      if (refuse(photo)) return Promise.reject(new Error('400: wrong file identifier'));
      return Promise.resolve({ photo: `photo-${++n}` });
    },
  };
  return { a, sent };
}

describe('/map', () => {
  it('uploads the photo once, then sends it by its file id', async () => {
    const m = fakeMap();
    const handle = mapCommand({ map: m.map });
    const first = answer();
    await handle(first.a);
    const second = answer();
    await handle(second.a);
    expect(first.sent).toEqual(['upload image/png']);
    expect(m.uploads).toEqual([['k1', 'photo-1']]);
    expect(second.sent).toEqual(['photo-1']);
  });

  it('uploads again when Telegram no longer takes the file id', async () => {
    const m = fakeMap({ key: 'k1', png: PNG, fileId: 'stale' });
    const warned: string[] = [];
    const r = answer((p) => p === 'stale');
    await mapCommand({ map: m.map, warn: (l) => warned.push(l) })(r.a);
    expect(r.sent).toEqual(['stale', 'upload image/png']);
    expect(m.uploads).toEqual([['k1', 'photo-1']]);
    expect(warned).toEqual([
      'map: sending by file id failed, uploading again: Error: 400: wrong file identifier',
    ]);
  });

  it("keeps the picture's id from the sent message the shell answers with (D237)", async () => {
    const m = fakeMap();
    const handle = mapCommand({ map: m.map });
    // MegaBotTron1999 0.1.114 resolves with the message's and the picture's ids, not the id alone.
    const sent = { message: 'm-1', photo: 'photo-1' };
    await handle({ text: () => Promise.resolve(undefined), photo: () => Promise.resolve(sent) });
    const second = answer();
    await handle(second.a);
    expect(m.uploads).toEqual([['k1', 'photo-1']]);
    expect(second.sent).toEqual(['photo-1']);
  });

  it.each([{ message: 'm-1' }, { message: 'm-1', photo: 7 }, null, 42])(
    'keeps no file id from an answer without a picture id (%j)',
    async (sent) => {
      const m = fakeMap();
      await mapCommand({ map: m.map })({
        text: () => Promise.resolve(undefined),
        photo: () => Promise.resolve(sent as never),
      });
      expect(m.uploads).toEqual([]);
    }
  );

  it('keeps no file id when Telegram gives none', async () => {
    const m = fakeMap();
    await mapCommand({ map: m.map })({
      text: () => Promise.resolve(undefined),
      photo: () => Promise.resolve({}),
    });
    expect(m.uploads).toEqual([]);
  });

  it('says the map is not ready while there is none', async () => {
    const r = answer();
    await mapCommand({ map: fakeMap(null).map })(r.a);
    expect(r.sent).toEqual([NOT_YET]);
  });
});
