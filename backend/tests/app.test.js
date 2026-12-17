import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";

// Dossiers isolés pour les tests (lus au chargement du service)
const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "convlocal-test-"));
process.env.STORAGE_DIR = path.join(tmpRoot, "storage");
process.env.TEMP_DIR = path.join(tmpRoot, "temp");

const { app } = await import("../src/app.js");
const service = await import("../src/services/file.service.js");

let server;
let baseUrl;

before(async () => {
  await service.initStorage();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(tmpRoot, { recursive: true, force: true });
});

// PNG 1×1 valide
const PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
    "1f15c4890000000d4944415478da6364f8ffbf1e000500020001e5272d" +
    "f30000000049454e44ae426082",
  "hex",
);

const upload = (name, type = "image/png", bytes = PNG_BYTES) => {
  const form = new FormData();
  form.append("convertedFile", new Blob([bytes], { type }), name);
  return fetch(`${baseUrl}/upload`, { method: "POST", body: form });
};

test("GET /health répond ok", async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok" });
});

test("upload puis download conserve le nom d'origine (accents compris)", async () => {
  const res = await upload("été photo.png");
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.fileName, "été photo.png");
  assert.ok(data.expiresAt > Date.now());

  const dl = await fetch(`${baseUrl}/download/${data.fileId}`, {
    headers: { Origin: "http://localhost:3000" },
  });
  assert.equal(dl.status, 200);
  // é est en Latin-1 : simple paramètre filename="…"
  assert.equal(
    dl.headers.get("content-disposition"),
    'attachment; filename="été photo.png"',
  );
  assert.match(
    dl.headers.get("access-control-expose-headers"),
    /Content-Disposition/,
  );
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()), PNG_BYTES);
});

test("nom hors Latin-1 transmis via filename* (RFC 5987)", async () => {
  const { fileId } = await (await upload("日本 🐱.png")).json();
  const dl = await fetch(`${baseUrl}/download/${fileId}`);
  assert.match(
    dl.headers.get("content-disposition"),
    /filename\*=UTF-8''%E6%97%A5%E6%9C%AC%20%F0%9F%90%B1\.png/,
  );
});

test("upload sans fichier → 400", async () => {
  const res = await fetch(`${baseUrl}/upload`, {
    method: "POST",
    body: new FormData(),
  });
  assert.equal(res.status, 400);
});

test("type de fichier refusé → 415 en JSON", async () => {
  const res = await upload("doc.txt", "text/plain", Buffer.from("hello"));
  assert.equal(res.status, 415);
  assert.match((await res.json()).error, /not allowed/);
});

test("identifiant invalide ou préfixe partiel → 404", async () => {
  const res = await upload("a.png");
  const { fileId } = await res.json();

  for (const id of ["inexistant", fileId.slice(0, 8), "..%2F..%2Fpackage.json"]) {
    const dl = await fetch(`${baseUrl}/download/${id}`);
    assert.equal(dl.status, 404, id);
  }
});

test("fichier expiré → 404 puis supprimé par le nettoyage", async () => {
  const res = await upload("old.png");
  const { fileId, expiresAt } = await res.json();

  await service.deleteExpiredFiles(expiresAt + 1);

  const dl = await fetch(`${baseUrl}/download/${fileId}`);
  assert.equal(dl.status, 404);
  await assert.rejects(fs.access(path.join(process.env.STORAGE_DIR, fileId)));
});

test("le nettoyage supprime les uploads temporaires orphelins", async () => {
  const orphan = path.join(process.env.TEMP_DIR, "orphan.png");
  await fs.writeFile(orphan, PNG_BYTES);
  await service.deleteExpiredFiles(Date.now() + 31 * 60 * 1000);
  await assert.rejects(fs.access(orphan));
});

test("origine CORS non autorisée → 403", async () => {
  const res = await fetch(`${baseUrl}/health`, {
    headers: { Origin: "https://malveillant.example" },
  });
  assert.equal(res.status, 403);
});

test("sanitizeFileName neutralise les chemins", () => {
  assert.equal(service.sanitizeFileName("../../etc/passwd"), "passwd");
  assert.equal(service.sanitizeFileName("a<b>:c?.png"), "a_b__c_.png");
  assert.equal(service.sanitizeFileName(""), "fichier");
});
