import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: process.env.BIBLE_DIARIES_WORKER_ROLE === "admin" ? "bible-diaries-admin" : "bible-diaries-waitlist",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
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
