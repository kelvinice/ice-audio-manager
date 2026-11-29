/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5174,
    strictPort: true,
  },
  clearScreen: false,
  build: {
    rollupOptions: {
      // The main window, and the mini player window (`mini.rs`).
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        mini: fileURLToPath(new URL("./mini.html", import.meta.url)),
      },
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
