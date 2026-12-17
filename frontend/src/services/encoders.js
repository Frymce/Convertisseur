// Encodeurs GIF et BMP en pur JavaScript.
// canvas.toBlob ne sait produire ni GIF (aucun navigateur) ni BMP (ni Firefox
// ni Safari) : on encode donc nous-mêmes à partir des pixels RGBA du canvas.

// ─── BMP ─────────────────────────────────────────────────────────────────────
// BMP 24 bits non compressé (lisible partout). L'alpha est aplati sur `background`.
export const encodeBMP = (rgba, width, height, background = [255, 255, 255]) => {
  const rowSize = Math.ceil((width * 3) / 4) * 4; // lignes alignées sur 4 octets
  const pixelBytes = rowSize * height;
  const fileSize = 54 + pixelBytes;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // BITMAPFILEHEADER
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true); // offset des pixels

  // BITMAPINFOHEADER
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positif = lignes de bas en haut
  view.setUint16(26, 1, true); // plans
  view.setUint16(28, 24, true); // bits par pixel
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true); // 72 DPI
  view.setInt32(42, 2835, true);

  const [bgR, bgG, bgB] = background;
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width * 4;
    let dst = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const i = src + x * 4;
      const a = rgba[i + 3] / 255;
      out[dst++] = Math.round(rgba[i + 2] * a + bgB * (1 - a));
      out[dst++] = Math.round(rgba[i + 1] * a + bgG * (1 - a));
      out[dst++] = Math.round(rgba[i] * a + bgR * (1 - a));
    }
  }

  return new Blob([buf], { type: 'image/bmp' });
};

// ─── GIF ─────────────────────────────────────────────────────────────────────
const ALPHA_THRESHOLD = 128;

// Palette : exacte si l'image a ≤ 256 couleurs, sinon palette uniforme 6×7×6.
const buildPalette = (rgba) => {
  let hasTransparency = false;
  const exact = new Map();
  let overflow = false;
  const n = rgba.length / 4;

  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (rgba[i + 3] < ALPHA_THRESHOLD) {
      hasTransparency = true;
      continue;
    }
    if (!overflow) {
      const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
      if (!exact.has(key)) {
        exact.set(key, exact.size);
        if (exact.size > 256) overflow = true;
      }
    }
  }

  const maxColors = hasTransparency ? 255 : 256;
  const transparentIndex = hasTransparency ? 0 : -1;
  const offset = hasTransparency ? 1 : 0;
  const palette = new Uint8Array(256 * 3);

  if (!overflow && exact.size <= maxColors) {
    for (const [key, idx] of exact) {
      const j = (idx + offset) * 3;
      palette[j] = (key >> 16) & 0xff;
      palette[j + 1] = (key >> 8) & 0xff;
      palette[j + 2] = key & 0xff;
    }
    const lookup = (r, g, b) => exact.get((r << 16) | (g << 8) | b) + offset;
    return { palette, transparentIndex, lookup };
  }

  // 6 niveaux de rouge × 7 de vert × 6 de bleu = 252 couleurs
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        const j = (r * 42 + g * 6 + b + offset) * 3;
        palette[j] = Math.round((r * 255) / 5);
        palette[j + 1] = Math.round((g * 255) / 6);
        palette[j + 2] = Math.round((b * 255) / 5);
      }
    }
  }
  const lookup = (r, g, b) =>
    Math.round((r * 5) / 255) * 42 +
    Math.round((g * 6) / 255) * 6 +
    Math.round((b * 5) / 255) +
    offset;
  return { palette, transparentIndex, lookup };
};

// Compression LZW à taille de code variable (spécification GIF89a).
const lzwEncode = (indices, minCodeSize) => {
  const out = [];
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;
  let table = new Map();
  let cur = 0;
  let curBits = 0;

  const emit = (code) => {
    cur |= code << curBits;
    curBits += codeSize;
    while (curBits >= 8) {
      out.push(cur & 0xff);
      cur >>>= 8;
      curBits -= 8;
    }
  };

  emit(clearCode);
  if (indices.length === 0) {
    emit(eoiCode);
    if (curBits > 0) out.push(cur & 0xff);
    return out;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const code = table.get(key);
    if (code !== undefined) {
      prefix = code;
      continue;
    }
    emit(prefix);
    if (nextCode === 4096) {
      emit(clearCode);
      table = new Map();
      nextCode = eoiCode + 1;
      codeSize = minCodeSize + 1;
    } else {
      if (nextCode >= 1 << codeSize) codeSize++;
      table.set(key, nextCode++);
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoiCode);
  if (curBits > 0) out.push(cur & 0xff);
  return out;
};

export const encodeGIF = (rgba, width, height) => {
  const { palette, transparentIndex, lookup } = buildPalette(rgba);

  const n = width * height;
  const indices = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    indices[p] =
      rgba[i + 3] < ALPHA_THRESHOLD
        ? transparentIndex
        : lookup(rgba[i], rgba[i + 1], rgba[i + 2]);
  }

  const lzw = lzwEncode(indices, 8);
  const bytes = [];
  const u16 = (v) => bytes.push(v & 0xff, (v >> 8) & 0xff);

  // En-tête + Logical Screen Descriptor (palette globale de 256 couleurs)
  for (const c of 'GIF89a') bytes.push(c.charCodeAt(0));
  u16(width);
  u16(height);
  bytes.push(0xf7, 0, 0);
  for (let j = 0; j < palette.length; j++) bytes.push(palette[j]);

  // Graphic Control Extension (transparence)
  if (transparentIndex >= 0) {
    bytes.push(0x21, 0xf9, 0x04, 0x01, 0, 0, transparentIndex, 0);
  }

  // Image Descriptor
  bytes.push(0x2c);
  u16(0);
  u16(0);
  u16(width);
  u16(height);
  bytes.push(0);

  // Données LZW en sous-blocs de 255 octets max
  bytes.push(8);
  for (let i = 0; i < lzw.length; i += 255) {
    const chunk = lzw.slice(i, i + 255);
    bytes.push(chunk.length, ...chunk);
  }
  bytes.push(0, 0x3b); // fin des données, trailer

  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
};
