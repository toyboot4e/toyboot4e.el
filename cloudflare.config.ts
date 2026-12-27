import { defineConfig } from "cf/config";

// biome-ignore lint/style/noDefaultExport: cf reads the default export
export default defineConfig({
  worker: {
    name: "toyboot4e-el",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    previewUrls: false,
  },
});
