import express from "express";
import cors from "cors";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fileRoutes from "./routes/file.routes.js";
import { initStorage, startCleanupInterval } from "./services/file.service.js";
import { startKeepAlive } from "./services/keepalive.service.js";
import { UnsupportedFileTypeError } from "./middlewares/upload.middleware.js";

// Origines autorisées : variable ALLOWED_ORIGINS (séparées par des virgules),
// par défaut le frontend de développement.
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : ["http://localhost:3000"];

class CorsError extends Error {}

const corsOptions = {
  origin: (origin, callback) => {
    // Requêtes sans origine (curl, Postman, navigation directe) acceptées
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new CorsError(`CORS: origin '${origin}' not allowed`));
    }
  },
  methods: ["GET", "POST"],
  // Permet au frontend de lire le nom du fichier et la date d'expiration
  exposedHeaders: ["Content-Disposition", "X-Expires-At"],
};

export const app = express();

app.use(cors(corsOptions));
app.use(express.json());

app.get("/health", (req, res) => res.json({ status: "ok" }));
app.use("/", fileRoutes);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Gestionnaire d'erreurs : toujours une réponse JSON
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({ error: err.message, code: err.code });
  }
  if (err instanceof UnsupportedFileTypeError) {
    return res.status(415).json({ error: err.message });
  }
  if (err instanceof CorsError) {
    return res.status(403).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export const startServer = async (port = process.env.PORT || 5000) => {
  await initStorage();
  startCleanupInterval();
  return app.listen(port, () => {
    console.log(`Backend démarré sur le port ${port}`);
    startKeepAlive();
  });
};

// Démarrage uniquement si le fichier est exécuté directement (pas lors des tests)
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  startServer();
}
