// Empêche la mise en veille de l'offre gratuite Render (après 15 min sans trafic)
// en appelant périodiquement la route /health via l'URL publique du service.
// Render fournit automatiquement RENDER_EXTERNAL_URL ; hors Render, rien n'est lancé.

const DEFAULT_INTERVAL_MINUTES = 10;

export const getKeepAliveConfig = (env = process.env) => {
  const baseUrl = (env.KEEP_ALIVE_URL || env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");
  const disabled = ["false", "0", "off"].includes(String(env.KEEP_ALIVE).toLowerCase());
  const minutes = Number(env.KEEP_ALIVE_INTERVAL_MINUTES) || DEFAULT_INTERVAL_MINUTES;

  if (!baseUrl || disabled) return null;
  return { url: `${baseUrl}/health`, intervalMs: minutes * 60 * 1000 };
};

export const startKeepAlive = (config = getKeepAliveConfig(), fetchImpl = fetch) => {
  if (!config) return null;

  const ping = async () => {
    try {
      const res = await fetchImpl(config.url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) console.warn(`Keep-alive : ${config.url} a répondu ${res.status}`);
    } catch (err) {
      console.warn(`Keep-alive : échec de l'appel à ${config.url} (${err.message})`);
    }
  };

  const timer = setInterval(ping, config.intervalMs);
  timer.unref();
  console.log(`Keep-alive actif : ${config.url} toutes les ${config.intervalMs / 60000} min`);
  return timer;
};
