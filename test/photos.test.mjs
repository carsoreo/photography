// Checks photos.js against the image files: every photo exists, has a thumbnail, matches its listed
// shape, and carries no EXIF/GPS metadata. Run with `node --test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root));

const sandbox = { window: {} };
vm.runInNewContext(read('photos.js').toString(), sandbox);
const photos = sandbox.window.PHOTOS;
const shown = photos.filter((p) => !p.hide); // hidden photos keep their files and links but are not on the page

// Reads a JPEG's markers: its pixel size (from the SOF segment) and whether it has an EXIF or XMP block.
function jpegInfo(buf) {
  assert.ok(buf[0] === 0xff && buf[1] === 0xd8, 'not a JPEG');
  let i = 2, exif = false;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new Error(`bad marker at byte ${i}`);
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xe1) exif = true; // APP1 holds EXIF (camera, GPS) or XMP metadata
    // SOF0-SOF15, except DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), exif };
    }
    i += 2 + len;
  }
  throw new Error('no SOF segment');
}

test('photos.js lists photos with the fields the gallery reads', () => {
  assert.ok(photos.length > 0);
  for (const p of photos) {
    for (const key of ['src', 'thumb', 'collection', 'date', 'camera', 'settings']) {
      assert.equal(typeof p[key], 'string', `${p.src}: ${key}`);
    }
    assert.ok(['wildlife', 'landscapes', 'street', 'details'].includes(p.collection), `${p.src}: collection ${p.collection}`);
    assert.ok(p.src.startsWith(`photos/${p.collection}/`), `${p.src} is outside its collection folder`);
    assert.ok(Number.isInteger(p.w) && Number.isInteger(p.h), `${p.src}: w/h`);
  }
});

// The EXIF charts in index.html parse these four values; a new shape (say a "2s" exposure) should fail here, not vanish from a chart.
test('every photo has the four camera settings the EXIF charts read', () => {
  for (const p of photos) assert.match(p.settings, /^\d+mm · f\/[\d.]+ · 1\/\d+s · ISO \d+$/, `${p.src}: ${p.settings}`);
});

test('titles are plain text, belong to photos in the shop, and leave the place to its own field', () => {
  for (const p of photos) {
    if (p.shop) assert.ok(p.title?.trim(), `${p.src} is in the shop but has no title`);
    if (p.title) assert.doesNotMatch(p.title, /[<>]|, (Olympic Peninsula|Durham|Tennessee|Chattanooga)$/, `${p.src}: ${p.title}`);
    if (p.crop) assert.ok(p.crop.length === 4 && p.crop.every((n) => n > 0 && n < 1), `${p.src}: crop`);
  }
});

test('no photo is listed twice', () => {
  const srcs = photos.map((p) => p.src);
  assert.equal(new Set(srcs).size, srcs.length);
});

// index.html uses a photo's file name as its link (#wildlife-30), so names must be unique across folders.
test('every photo has its own link name', () => {
  // An old name (`was`) is a link too.
  const names = photos.flatMap((p) => [p.src.match(/([^/]+)\.\w+$/)[1], p.was ?? []].flat());
  assert.equal(new Set(names).size, names.length);
});

test("every photo and thumbnail exists, has the listed shape and no EXIF", () => {
  for (const p of photos) {
    const full = jpegInfo(read(p.src));
    // w and h only set the grid tile's aspect ratio, so they must match the image's shape, not its pixels.
    assert.ok(Math.abs(full.w / full.h - p.w / p.h) < 0.01, `${p.src}: listed as ${p.w}x${p.h}, image is ${full.w}x${full.h}`);
    assert.equal(full.exif, false, `${p.src} still has EXIF or XMP metadata`);

    const thumb = jpegInfo(read(p.thumb));
    assert.equal(thumb.exif, false, `${p.thumb} still has EXIF or XMP metadata`);
    const small = webpInfo(read(p.thumb.replace('-sm.jpg', '-xs.webp')));
    assert.equal(small.meta, false, `${p.thumb}: the 480px copy has metadata`);
    assert.equal(Math.max(small.w, small.h), 480, `${p.thumb}: the 480px copy is ${small.w}x${small.h}`);
    assert.ok(Math.abs(small.w / small.h - full.w / full.h) < 0.02, `${p.thumb}: the 480px copy has a different shape`);
    assert.ok(thumb.w < full.w, `${p.thumb} is not smaller than the full image`);
    // Same orientation and aspect ratio (within rounding), so the grid doesn't crop wrongly.
    assert.ok(Math.abs(thumb.w / thumb.h - full.w / full.h) < 0.02, `${p.thumb} has a different aspect ratio`);
  }
});

test('every image in photos/ is listed, so nothing is published by accident', () => {
  const listed = new Set(photos.flatMap((p) => [p.src, p.thumb, p.thumb.replace('-sm.jpg', '-xs.webp')]));
  for (const dir of fs.readdirSync(new URL('photos/', root))) {
    for (const file of fs.readdirSync(new URL(`photos/${dir}/`, root))) {
      assert.ok(listed.has(`photos/${dir}/${file}`), `photos/${dir}/${file} is not in photos.js`);
    }
  }
});

// Pixel size of a WebP, and whether it has a metadata chunk. VP8X holds the size of files with transparency,
// VP8L of lossless ones and "VP8 " of the rest.
function webpInfo(buf) {
  assert.ok(buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP', 'not a WebP');
  let size, meta = false;
  for (let i = 12; i + 8 <= buf.length;) {
    const kind = buf.toString('latin1', i, i + 4), len = buf.readUInt32LE(i + 4), d = i + 8;
    if (kind === 'EXIF' || kind === 'XMP ') meta = true;
    if (kind === 'VP8X') size = { w: buf.readUIntLE(d + 4, 3) + 1, h: buf.readUIntLE(d + 7, 3) + 1 };
    if (kind === 'VP8L') { const n = buf.readUInt32LE(d + 1); size ??= { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
    if (kind === 'VP8 ') size ??= { w: buf.readUInt16LE(d + 6) & 0x3fff, h: buf.readUInt16LE(d + 8) & 0x3fff };
    i = d + len + (len & 1);
  }
  return { ...size, meta };
}
const html = read('index.html').toString(), app = read('app.js').toString();

test('the hero layers have the size the page gives them and no metadata', () => {
  for (const name of ['hero-sky.webp', 'hero-eagle.webp']) {
    const { w, h, meta } = webpInfo(read(name));
    assert.equal(meta, false, `${name} has metadata`);
    assert.match(html, new RegExp(`src="${name}" width="${w}" height="${h}"`), `${name} is ${w}x${h}`);
  }
  // The sky was 633 KB as a JPEG; the first screen should not grow back to that.
  assert.ok(read('hero-sky.webp').length + read('hero-eagle.webp').length < 250_000);
});

test('every collection has a cover at both widths, made from a listed photo, without metadata', () => {
  const covers = [...app.matchAll(/cover: '([\w-]+)'/g)].map((m) => m[1]);
  assert.equal(covers.length, 4);
  for (const name of covers) {
    const photo = shown.find((p) => p.src.endsWith(`/${name}.jpg`));
    assert.ok(photo, `${name} is not shown`);
    for (const width of [1200, 2000]) {
      const { w, h, meta } = webpInfo(read(`covers/${name}-${width}.webp`));
      assert.equal(w, width);
      assert.ok(Math.abs(w / h - photo.w / photo.h) < 0.01, `covers/${name}-${width}.webp has a different shape`);
      assert.equal(meta, false, `covers/${name}-${width}.webp has metadata`);
    }
  }
});

// The histogram and the filmstrip read this sheet by position, so a photo added without rebuilding it shows the wrong picture.
test('the sheet of miniatures covers every photo shown and every photo has a tone', () => {
  const [, cell, cols] = app.match(/CELL = (\d+), COLS = (\d+)/).map(Number);
  const { w, h, meta } = webpInfo(read('sheet.webp'));
  assert.deepEqual([w, h], [cols * cell, Math.ceil(shown.length / cols) * cell], 'run python tools/make_sheet.py');
  assert.equal(meta, false, 'sheet.webp has metadata');
  for (const p of photos) assert.match(p.tone ?? '', /^#[0-9a-f]{6}$/, `${p.src} has no tone; run python tools/make_sheet.py`);
});

test('the page loads nothing from another site, and its local files and in-page links exist', () => {
  const css = read('style.css').toString();
  for (const [, url] of html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) {
    if (url.startsWith('data:')) continue;
    assert.ok(!/^https?:/.test(url), `${url} is loaded from another site`);
    assert.ok(fs.existsSync(new URL(url, root)), `${url} is missing`);
  }
  for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(new URL(url, root)), `${url} is missing`);
  // The four collections are sections that app.js builds.
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]).concat('wildlife', 'landscapes', 'street', 'details');
  assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `#${id} has no element`);
});

test('the README photo count matches photos.js', () => {
  const badge = read('README.md').toString().match(/badge\/photos-(\d+)-/);
  assert.equal(Number(badge?.[1]), shown.length);
});

test('the security policy allows exactly the inline scripts on the page', () => {
  const html = read('index.html').toString().replaceAll('\r\n', '\n');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  assert.deepEqual(csp.match(/'sha256-[^']+'/g), inline, `script-src should list ${inline.join(' ')}`);
  assert.doesNotMatch(html, /<[^>]+\son\w+="/, 'inline handlers are blocked by the policy');
});
