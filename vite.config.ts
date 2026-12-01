import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";

const host = process.env.TAURI_DEV_HOST;
const here = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  test: {
    environment: "jsdom",
    alias: {
      // Node's loader rejects root-relative public URLs on Windows; resolve the logo to its file instead.
      "/noty-logo.png": `${here}public/noty-logo.png`,
    },
  },
});
