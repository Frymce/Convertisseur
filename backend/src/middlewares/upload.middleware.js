import multer from "multer";
import path from "path";
import fs from "fs-extra";
import { TEMP_DIR } from "../services/file.service.js";

export const MAX_FILE_SIZE = 50 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.ensureDir(TEMP_DIR)
      .then(() => cb(null, TEMP_DIR))
      .catch((err) => cb(err));
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueName + path.extname(file.originalname));
  },
});

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/heic",
  "image/heif",
];

export class UnsupportedFileTypeError extends Error {
  constructor(mimetype) {
    super(`File type not allowed: ${mimetype}`);
    this.name = "UnsupportedFileTypeError";
  }
}

const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new UnsupportedFileTypeError(file.mimetype), false);
  }
};

export const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter,
});
