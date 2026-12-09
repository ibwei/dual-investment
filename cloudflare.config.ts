import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "tools",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-09",
    // Node crypto (OKX/Binance HMAC) and fetch timeouts.
    compatibilityFlags: ["nodejs_compat"],
    // Becomes a Worker custom domain on deploy, but only if this account
    // owns the berrylabs.online zone.
    domains: ["tools.berrylabs.online"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
