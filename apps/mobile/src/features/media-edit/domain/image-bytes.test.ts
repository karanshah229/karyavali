import * as fs from 'node:fs';
import * as path from 'node:path';

import { inspectImage, sniffImage, webpHasAlpha, withoutHiddenData } from './image-bytes';

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: (Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const has = (b: Uint8Array | null, s: string) => Buffer.from(b!).includes(s);
const located = () =>
  new Uint8Array(
    fs.readFileSync(path.join(__dirname, '../../../../maestro/fixtures/located-photo.jpg')),
  );

const segment = (marker: number, body: Uint8Array | number[]) =>
  join([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255], body);
const START = [0xff, 0xd8];
const END = [0xff, 0xd9];
const FRAME = segment(0xc0, [8, 0, 30, 0, 40, 1, 1, 0x11, 0]);
const SCAN = join(segment(0xda, [1, 1, 0, 0, 63, 0]), [1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4]);

const chunk = (type: string, body: Uint8Array | number[] = []) =>
  join([0, 0, body.length >> 8, body.length & 255], text(type), body, [9, 9, 9, 9]);
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk('IHDR', [0, 0, 0, 40, 0, 0, 0, 30, 8, 6, 0, 0, 0]);

describe('JPEG', () => {
  it('takes the place, the camera and comments out of a photo and leaves the picture', () => {
    const photo = located();
    // The fixture really has them, or this test proves nothing.
    expect(has(photo, 'Exif')).toBe(true);
    expect(has(photo, 'Example Phone')).toBe(true);
    expect(has(photo, 'Greenwich')).toBe(true);
    expect(inspectImage(photo)).toEqual({
      kind: 'jpeg',
      width: 2400,
      height: 1800,
      orientation: 6,
    });
    const clean = withoutHiddenData(photo);
    for (const word of ['Exif', 'Example', 'Greenwich']) expect(has(clean, word)).toBe(false);
    expect(inspectImage(clean!)).toMatchObject({ width: 2400, height: 1800, orientation: 1 });
    // From the scan on, not one byte of the picture changed.
    const scan = Buffer.from(photo).lastIndexOf(Buffer.from([0xff, 0xda]));
    expect(Buffer.from(clean!).includes(Buffer.from(photo.subarray(scan)))).toBe(true);
  });

  it('keeps what colours need and drops the rest, also what hangs behind the picture', () => {
    const jpeg = join(
      START,
      segment(0xe0, text('JFIF\0xx')),
      segment(0xe1, text('http://ns.adobe.com/xap/1.0/\0<gps/>')),
      segment(0xe2, text('ICC_PROFILE\0abc')),
      segment(0xe2, text('MPF\0second')),
      segment(0xed, text('Photoshop 3.0')),
      segment(0xee, text('Adobe\0d')),
      segment(0xfe, text('comment')),
      FRAME,
      SCAN,
      segment(0xc4, [0]),
      SCAN,
      END,
      text('MotionPhoto video'),
    );
    const clean = withoutHiddenData(jpeg);
    for (const word of ['JFIF', 'ICC_PROFILE', 'Adobe\0']) expect(has(clean, word)).toBe(true);
    for (const word of ['adobe.com', 'MPF', 'Photoshop', 'comment', 'Motion'])
      expect(has(clean, word)).toBe(false);
    expect([...clean!.slice(-2)]).toEqual(END);
    expect(Buffer.from(clean!).includes(Buffer.from(join(SCAN, segment(0xc4, [0]), SCAN)))).toBe(
      true,
    );
  });

  it('gives up on a file it does not understand', () => {
    expect(withoutHiddenData(join(START, FRAME, SCAN))).toBeNull();
    expect(withoutHiddenData(join(START, [0xff, 0xe1, 0xff, 0xff], [1, 2]))).toBeNull();
    expect(withoutHiddenData(join(START, [0xff, 0xe0, 0, 0]))).toBeNull();
  });
});

describe('PNG', () => {
  it('drops text, time and XMP', () => {
    const png = join(
      PNG,
      IHDR,
      chunk('iCCP', [1]),
      chunk('tEXt', text('Location\0home')),
      chunk('iTXt', text('XML:com.adobe.xmp')),
      chunk('tIME', [1]),
      chunk('tRNS', [1]),
      chunk('IDAT', [5, 6]),
      chunk('IEND'),
      text('more'),
    );
    expect(inspectImage(png)).toMatchObject({ kind: 'png', width: 40, height: 30 });
    expect(withoutHiddenData(png)).toEqual(
      join(PNG, IHDR, chunk('iCCP', [1]), chunk('tRNS', [1]), chunk('IDAT', [5, 6]), chunk('IEND')),
    );
  });

  it('has one with EXIF saved again: it may have to be turned', () => {
    expect(
      withoutHiddenData(join(PNG, IHDR, chunk('eXIf', [1]), chunk('IDAT'), chunk('IEND'))),
    ).toBeNull();
    expect(withoutHiddenData(join(PNG, IHDR, chunk('IDAT', [1])))).toBeNull();
  });
});

describe('GIF', () => {
  const head = join(text('GIF89a'), [40, 0, 30, 0, 0x80, 0, 0], [0, 0, 0, 255, 255, 255]);
  const loop = join([0x21, 0xff, 11], text('NETSCAPE2.0'), [3, 1, 0, 0, 0]);
  const xmp = join([0x21, 0xff, 11], text('XMP DataXMP'), [4], text('home'), [0]);
  const comment = join([0x21, 0xfe, 4], text('note'), [0]);
  const frame = join(
    [0x21, 0xf9, 4, 0, 10, 0, 0, 0],
    [0x2c, 0, 0, 0, 0, 40, 0, 30, 0, 0],
    [2, 2, 0x4c, 1, 0],
  );

  it('keeps every frame and the repeat, drops notes', () => {
    const gif = join(head, loop, xmp, frame, comment, frame, [0x3b], text('tail'));
    expect(inspectImage(gif)).toMatchObject({ kind: 'gif', width: 40, height: 30 });
    expect(withoutHiddenData(gif)).toEqual(join(head, loop, frame, frame, [0x3b]));
  });

  it('keeps the frames of one that is cut off', () => {
    expect(withoutHiddenData(join(head, frame, frame.slice(0, 12)))).toEqual(
      join(head, frame, frame.slice(0, 8), [0x3b]),
    );
    expect(withoutHiddenData(head)).toBeNull();
  });
});

it('knows a picture by its bytes', () => {
  expect(sniffImage(join([0, 0, 0, 24], text('ftypheic')))).toBe('heic');
  expect(sniffImage(join([0, 0, 0, 24], text('ftypisom')))).toBeNull();
  expect(sniffImage(text('RIFFxxxxWEBPVP8 '))).toBe('webp');
  expect(sniffImage(text('%PDF-1.7'))).toBeNull();
  expect(sniffImage(new Uint8Array())).toBeNull();
});

it('reads from a WebP if anything is see-through, and says yes when unsure', () => {
  const webp = (type: string, flags = 0) =>
    join(text('RIFFxxxxWEBP'), text(type), [10, 0, 0, 0, flags]);
  expect(webpHasAlpha(webp('VP8 '))).toBe(false);
  expect(webpHasAlpha(webp('VP8X', 0x20))).toBe(false);
  expect(webpHasAlpha(webp('VP8X', 0x10))).toBe(true);
  expect(webpHasAlpha(webp('VP8L'))).toBe(true);
  expect(webpHasAlpha(text('nothing'))).toBe(true);
});
