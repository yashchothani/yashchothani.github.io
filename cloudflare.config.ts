import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zen-mahjong",
    compatibilityDate: "2026-12-26",
    entrypoint: "./src/index.ts",
    workersDev: true,
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*"],
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
