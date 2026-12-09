import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "tools",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-09",
    // Node crypto (OKX/Binance HMAC) and fetch timeouts.
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // 币安公开接口从 Cloudflare 出口会被拦。请求改由这台自有服务器转发，路径后面再接 /bapi/...
      BINANCE_PROXY_URL: bindings.text("https://api-cex-dex-tracker.berrylabs.online/api/binance/forward"),
    },
  }),
});
