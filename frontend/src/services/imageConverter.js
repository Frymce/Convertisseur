import { encodeBMP, encodeGIF } from './encoders';

export const FORMATS = ['jpeg', 'png', 'webp', 'gif', 'bmp'];

// Qualité des formats avec perte : 1.0 produit des fichiers inutilement lourds.
const LOSSY_QUALITY = 0.92;

// Formats sans canal alpha : la transparence est aplatie sur fond blanc
// (sinon canvas.toBlob en JPEG la rend en noir).
const OPAQUE_FORMATS = new Set(['jpeg', 'bmp']);

export const isHeicFile = (file) => {
  const ext = file.name.split('.').pop().toLowerCase();
  return (
    ext === 'heic' ||
    ext === 'heif' ||
    file.type === 'image/heic' ||
    file.type === 'image/heif'
  );
};

export const decodeHeic = async (file) => {
  try {
    const heic2any = (await import('heic2any')).default;
    const result = await heic2any({ blob: file, toType: 'image/png' });
    return Array.isArray(result) ? result[0] : result;
  } catch {
    throw new Error('Impossible de décoder le fichier HEIC');
  }
};

const loadImage = (blob) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire l'image"));
    };
    img.src = url;
  });

const canvasToBlob = (canvas, mimeType, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        // Certains navigateurs renvoient silencieusement du PNG pour un type
        // non supporté : on le détecte pour ne pas mentir sur le format.
        if (!blob || blob.type !== mimeType) {
          reject(new Error(`Format ${mimeType} non supporté par ce navigateur`));
        } else {
          resolve(blob);
        }
      },
      mimeType,
      quality,
    );
  });

const encodeCanvas = async (canvas, format) => {
  switch (format) {
    case 'jpeg':
      return canvasToBlob(canvas, 'image/jpeg', LOSSY_QUALITY);
    case 'webp':
      return canvasToBlob(canvas, 'image/webp', LOSSY_QUALITY);
    case 'png':
      return canvasToBlob(canvas, 'image/png');
    case 'gif':
    case 'bmp': {
      const ctx = canvas.getContext('2d');
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return format === 'gif'
        ? encodeGIF(data, canvas.width, canvas.height)
        : encodeBMP(data, canvas.width, canvas.height);
    }
    default:
      throw new Error(`Format non supporté : ${format}`);
  }
};

export const convertImage = async (file, targetFormat) => {
  const format = targetFormat.toLowerCase();
  if (!FORMATS.includes(format)) {
    throw new Error(`Format non supporté : ${targetFormat}`);
  }

  // Nom de base sans extension (gère les noms contenant plusieurs points)
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  const source = isHeicFile(file) ? await decodeHeic(file) : file;
  const img = await loadImage(source);

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  if (!canvas.width || !canvas.height) {
    throw new Error('Image vide ou dimensions inconnues');
  }

  const ctx = canvas.getContext('2d');
  if (OPAQUE_FORMATS.has(format)) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const blob = await encodeCanvas(canvas, format);
  const ext = format === 'jpeg' ? 'jpg' : format;

  return { blob, format, fileName: `${baseName}.${ext}` };
};
