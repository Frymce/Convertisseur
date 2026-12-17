import fs from "fs-extra";
import {
  storeFile,
  getFile,
  FileNotFoundError,
} from "../services/file.service.js";

// Multer 1.x décode le nom de fichier en latin1 : on le ré-interprète en UTF-8
// pour conserver les accents (ex. « été.png »).
const decodeOriginalName = (name) => {
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? name : decoded;
};

export const uploadConvertedFile = async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file provided" });
  }

  try {
    const fileInfo = await storeFile(
      req.file.path,
      decodeOriginalName(req.file.originalname),
    );

    res.status(201).json({
      success: true,
      fileId: fileInfo.fileId,
      fileName: fileInfo.name,
      downloadUrl: `/download/${fileInfo.fileId}`,
      expiresAt: fileInfo.expiresAt,
    });
  } catch (err) {
    await fs.remove(req.file.path).catch(() => {});
    next(err);
  }
};

export const downloadFile = async (req, res, next) => {
  let file;
  try {
    file = await getFile(req.params.fileId);
  } catch (err) {
    if (err instanceof FileNotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    return next(err);
  }

  res.setHeader("X-Expires-At", String(file.expiresAt));
  res.download(file.path, file.name, (err) => {
    if (!err) return;
    if (res.headersSent) {
      // Transfert interrompu en cours de route : on ne peut plus répondre.
      res.destroy(err);
    } else {
      res.status(404).json({ error: "File not found or expired" });
    }
  });
};
