import { encodeBMP, encodeGIF } from './encoders';

// jsdom ne fournit ni Response ni Blob.arrayBuffer : on passe par FileReader
const blobBytes = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

// Décodeur GIF minimal (une seule image, palette globale) pour vérifier l'encodeur
const decodeGIF = (bytes) => {
  const u16 = (o) => bytes[o] | (bytes[o + 1] << 8);
  expect(String.fromCharCode(...bytes.slice(0, 6))).toBe('GIF89a');
  const width = u16(6);
  const height = u16(8);
  const palette = bytes.slice(13, 13 + 768);
  let pos = 13 + 768;
  let transparent = -1;

  while (bytes[pos] === 0x21) {
    if (bytes[pos + 1] === 0xf9 && bytes[pos + 3] & 1) transparent = bytes[pos + 6];
    pos += 2;
    while (bytes[pos]) pos += bytes[pos] + 1;
    pos++;
  }
  expect(bytes[pos]).toBe(0x2c);
  pos += 10;
  const minCodeSize = bytes[pos++];
  const data = [];
  while (bytes[pos]) {
    data.push(...bytes.slice(pos + 1, pos + 1 + bytes[pos]));
    pos += bytes[pos] + 1;
  }
  expect(bytes[pos + 1]).toBe(0x3b);

  // LZW
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let dict = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < clear; i++) dict[i] = [i];
    dict[clear] = [];
    dict[eoi] = [];
    codeSize = minCodeSize + 1;
  };
  reset();
  const out = [];
  let bit = 0;
  let prev = null;
  for (;;) {
    let code = 0;
    for (let i = 0; i < codeSize; i++, bit++) {
      code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
    }
    if (code === clear) { reset(); prev = null; continue; }
    if (code === eoi) break;
    let entry;
    if (code < dict.length) entry = dict[code];
    else entry = [...dict[prev], dict[prev][0]];
    out.push(...entry);
    if (prev !== null) {
      dict.push([...dict[prev], entry[0]]);
      if (dict.length === 1 << codeSize && codeSize < 12) codeSize++;
    }
    prev = code;
  }

  return { width, height, palette, transparent, indices: out };
};

test('encodeGIF : palette exacte et transparence', async () => {
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,   0, 255, 0, 255,
    0, 0, 255, 255,   0, 0, 0, 0,
  ]);
  const gif = decodeGIF(await blobBytes(encodeGIF(rgba, 2, 2)));

  expect(gif.width).toBe(2);
  expect(gif.height).toBe(2);
  expect(gif.indices).toHaveLength(4);
  expect(gif.indices[3]).toBe(gif.transparent);
  const color = (i) => Array.from(gif.palette.slice(i * 3, i * 3 + 3));
  expect(color(gif.indices[0])).toEqual([255, 0, 0]);
  expect(color(gif.indices[1])).toEqual([0, 255, 0]);
  expect(color(gif.indices[2])).toEqual([0, 0, 255]);
});

test('encodeGIF : grande image multicolore (LZW au-delà de 4096 codes)', async () => {
  const w = 300;
  const h = 200;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    rgba[p * 4] = (p * 7) % 256;
    rgba[p * 4 + 1] = (p * 13) % 256;
    rgba[p * 4 + 2] = (p * 31) % 256;
    rgba[p * 4 + 3] = 255;
  }
  const gif = decodeGIF(await blobBytes(encodeGIF(rgba, w, h)));
  expect(gif.indices).toHaveLength(w * h);

  // Chaque pixel décodé doit être proche de l'original (palette 6×7×6)
  for (let p = 0; p < w * h; p += 997) {
    const j = gif.indices[p] * 3;
    expect(Math.abs(gif.palette[j] - rgba[p * 4])).toBeLessThanOrEqual(26);
    expect(Math.abs(gif.palette[j + 1] - rgba[p * 4 + 1])).toBeLessThanOrEqual(22);
    expect(Math.abs(gif.palette[j + 2] - rgba[p * 4 + 2])).toBeLessThanOrEqual(26);
  }
});

test('encodeBMP : en-tête, padding et ordre BGR bas → haut', async () => {
  // 3×2 : ligne du haut rouge, ligne du bas bleu semi-transparent
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,  255, 0, 0, 255,  255, 0, 0, 255,
    0, 0, 255, 128,  0, 0, 255, 128,  0, 0, 255, 128,
  ]);
  const bytes = await blobBytes(encodeBMP(rgba, 3, 2));
  const view = new DataView(bytes.buffer);

  expect(String.fromCharCode(bytes[0], bytes[1])).toBe('BM');
  const rowSize = 12; // 3 px × 3 octets = 9 → aligné sur 12
  expect(bytes.length).toBe(54 + rowSize * 2);
  expect(view.getUint32(2, true)).toBe(bytes.length);
  expect(view.getInt32(18, true)).toBe(3);
  expect(view.getInt32(22, true)).toBe(2);
  expect(view.getUint16(28, true)).toBe(24);

  // Première ligne stockée = ligne du bas (bleu aplati sur blanc)
  expect(Array.from(bytes.slice(54, 57))).toEqual([255, 127, 127]);
  // Seconde ligne stockée = ligne du haut (rouge) en BGR
  expect(Array.from(bytes.slice(54 + rowSize, 57 + rowSize))).toEqual([0, 0, 255]);
});
