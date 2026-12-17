import fs from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as uuidv4, validate as uuidValidate } from "uuid";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.resolve(__dirname, "../../storage");
export const TEMP_DIR = process.env.TEMP_DIR
  ? path.resolve(process.env.TEMP_DIR)
  : path.resolve(__dirname, "../../temp_uploads");

export const EXPIRATION_MINUTES = 30;
const EXPIRATION_MS = EXPIRATION_MINUTES * 60 * 1000;

const META_FILE = "meta.json";

export class FileNotFoundError extends Error {
  constructor(message = "File not found or expired") {
    super(message);
    this.name = "FileNotFoundError";
  }
}

export const initStorage = async () => {
  await fs.ensureDir(STORAGE_DIR);
  await fs.ensureDir(TEMP_DIR);
};

// Nettoie un nom de fichier fourni par le client : pas de chemin, pas de
// caractères de contrôle ni de caractères interdits sous Windows.
export const sanitizeFileName = (name) => {
  const base = path.basename(String(name || "")).normalize("NFC");
  const cleaned = base
    // eslint-disable-next-line no-control-regex -- on retire volontairement les caractères de contrôle
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 200);
  return cleaned || "fichier";
};

// Chaque fichier partagé est stocké dans son propre dossier :
//   storage/<uuid>/<nom original>
//   storage/<uuid>/meta.json  → { originalName, storedName, createdAt, expiresAt }
export const storeFile = async (tempPath, originalName) => {
  const fileId = uuidv4();
  const dir = path.join(STORAGE_DIR, fileId);
  const name = sanitizeFileName(originalName);
  const storedName = name === META_FILE ? `_${name}` : name;
  const createdAt = Date.now();
  const expiresAt = createdAt + EXPIRATION_MS;

  await fs.ensureDir(dir);
  try {
    await fs.move(tempPath, path.join(dir, storedName));
    await fs.writeJson(path.join(dir, META_FILE), {
      originalName: name,
      storedName,
      createdAt,
      expiresAt,
    });
  } catch (err) {
    await fs.remove(dir);
    throw err;
  }

  return { fileId, name, expiresAt };
};

const readMeta = async (dir) => {
  try {
    return await fs.readJson(path.join(dir, META_FILE));
  } catch {
    return null;
  }
};

export const getFile = async (fileId) => {
  // Valider l'identifiant évite toute traversée de chemin ou correspondance partielle.
  if (!uuidValidate(fileId)) {
    throw new FileNotFoundError();
  }

  const dir = path.join(STORAGE_DIR, fileId);
  const meta = await readMeta(dir);

  if (!meta || Date.now() > meta.expiresAt) {
    throw new FileNotFoundError();
  }

  const filePath = path.join(dir, meta.storedName);
  if (!(await fs.pathExists(filePath))) {
    throw new FileNotFoundError();
  }

  return { path: filePath, name: meta.originalName, expiresAt: meta.expiresAt };
};

export const deleteExpiredFiles = async (now = Date.now()) => {
  // Fichiers partagés : expiration selon meta.json (repli sur mtime si absent/corrompu)
  for (const entry of await fs.readdir(STORAGE_DIR)) {
    const entryPath = path.join(STORAGE_DIR, entry);
    try {
      const meta = await readMeta(entryPath);
      const expiresAt =
        meta?.expiresAt ?? (await fs.stat(entryPath)).mtimeMs + EXPIRATION_MS;
      if (now > expiresAt) {
        await fs.remove(entryPath);
      }
    } catch (err) {
      console.error(`Cleanup error on ${entryPath}:`, err);
    }
  }

  // Uploads temporaires orphelins (upload interrompu, erreur serveur…)
  for (const entry of await fs.readdir(TEMP_DIR)) {
    const entryPath = path.join(TEMP_DIR, entry);
    try {
      const stats = await fs.stat(entryPath);
      if (now - stats.mtimeMs > EXPIRATION_MS) {
        await fs.remove(entryPath);
      }
    } catch (err) {
      console.error(`Cleanup error on ${entryPath}:`, err);
    }
  }
};

export const startCleanupInterval = (intervalMinutes = 10) => {
  const timer = setInterval(
    async () => {
      try {
        await deleteExpiredFiles();
      } catch (error) {
        console.error("Cleanup error:", error);
      }
    },
    intervalMinutes * 60 * 1000,
  );
  timer.unref();
  return timer;
};
