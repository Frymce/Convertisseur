import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { getKeepAliveConfig, startKeepAlive } from "../src/services/keepalive.service.js";

test("désactivé hors Render (pas d'URL)", () => {
  assert.equal(getKeepAliveConfig({}), null);
});

test("utilise RENDER_EXTERNAL_URL et 10 min par défaut", () => {
  assert.deepEqual(
    getKeepAliveConfig({ RENDER_EXTERNAL_URL: "https://convlocal.onrender.com/" }),
    { url: "https://convlocal.onrender.com/health", intervalMs: 600_000 },
  );
});

test("KEEP_ALIVE=false le désactive, l'intervalle est configurable", () => {
  const env = { RENDER_EXTERNAL_URL: "https://x.onrender.com" };
  assert.equal(getKeepAliveConfig({ ...env, KEEP_ALIVE: "false" }), null);
  assert.equal(
    getKeepAliveConfig({ ...env, KEEP_ALIVE_INTERVAL_MINUTES: "5" }).intervalMs,
    300_000,
  );
});

test("appelle /health à chaque intervalle et survit aux erreurs", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (calls.length === 1) throw new Error("réseau");
    return { ok: true, status: 200 };
  };

  const timer = startKeepAlive({ url: "https://x/health", intervalMs: 1000 }, fetchImpl);
  mock.timers.tick(1000);
  await Promise.resolve();
  mock.timers.tick(1000);
  await Promise.resolve();

  assert.deepEqual(calls, ["https://x/health", "https://x/health"]);
  clearInterval(timer);
  mock.timers.reset();
  mock.restoreAll();
});
