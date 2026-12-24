// 極簡 PNG 解碼（8-bit RGBA / RGB / palette、非交錯）→ { w, h, data(RGBA) }。立繪只有這幾種，免裝套件。
import { inflateSync } from 'node:zlib';

const CHANNELS = { 2: 3, 3: 1, 6: 4 };

export function decodePng(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), depth = buf[24], type = buf[25], interlace = buf[28];
  const ch = CHANNELS[type];
  if (depth !== 8 || !ch || interlace) throw new Error(`unsupported png: depth ${depth} type ${type} interlace ${interlace}`);
  const idat = [];
  let plte, trns = Buffer.alloc(0);
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), name = buf.toString('latin1', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
    if (name === 'IDAT') idat.push(body);
    else if (name === 'PLTE') plte = body;
    else if (name === 'tRNS') trns = body;
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch, px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst + x - stride] : 0, c = x >= ch && y ? px[dst + x - stride - ch] : 0;
      let add = 0;
      if (f === 1) add = a;
      else if (f === 2) add = b;
      else if (f === 3) add = (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[dst + x] = raw[src + x] + add;
    }
  }
  if (type === 6) return { w, h, data: px };
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (type === 3) { const k = px[i]; data.set([plte[k * 3], plte[k * 3 + 1], plte[k * 3 + 2], trns[k] ?? 255], i * 4); }
    else data.set([px[i * 3], px[i * 3 + 1], px[i * 3 + 2], 255], i * 4);
  }
  return { w, h, data };
}
