import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: {
      "@": projectRoot,
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3002,
    strictPort: true,
    allowedHosts: [
      "absurd-challenge-scorecard.ngrok-free.dev",
      ".ngrok-free.app",
      ".ngrok-free.dev",
    ],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3003",
        changeOrigin: false,
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
