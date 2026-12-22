// A small PNG writer (RGBA, 8 bits), so the tests make their own pictures with nothing installed. A picture is drawn a
// row at a time: rowAt(y) gives that row's pixels (a Buffer of width × 4), and equal rows can be the same Buffer.
import zlib from 'node:zlib';

const TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, sum]);
};

/** A PNG file (a Buffer) of w × h, row y drawn from rowAt(y). */
export function encodePng(w, h, rowAt) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * stride] = 0; // no filter
    rowAt(y).copy(raw, y * stride + 1);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8; // bits per colour
  head[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * A picture of w × h: one colour, with rectangles over it (later ones on top). Colours are [r, g, b] or [r, g, b, a].
 * Rows that cross the same rectangles share one Buffer, so a page 29,000 px tall costs little to draw.
 */
export function picture(w, h, background, rects = []) {
  const rgba = (c) => [c[0], c[1], c[2], c.length > 3 ? c[3] : 255];
  const cache = new Map();
  return encodePng(w, h, (y) => {
    const on = rects.filter((r) => y >= r.y && y < r.y + r.h);
    const key = on.map((r) => rects.indexOf(r)).join(',');
    if (cache.has(key)) return cache.get(key);
    const row = Buffer.alloc(w * 4);
    const bg = rgba(background);
    for (let x = 0; x < w; x += 1) row.set(bg, x * 4);
    for (const r of on) {
      const c = rgba(r.color);
      for (let x = Math.max(0, r.x); x < Math.min(w, r.x + r.w); x += 1) row.set(c, x * 4);
    }
    cache.set(key, row);
    return row;
  });
}
