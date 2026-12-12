import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "jobexe-web",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-12",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"]
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      // Non-secret var: safe to keep in the repository.
      API_URL: bindings.text("https://jobexe-api.onrender.com"),
      // Secret: value comes from .dev.vars locally and from
      // `wrangler secret put API_TOKEN` in production. Never committed.
      API_TOKEN: bindings.secret()
    }
  })
});
