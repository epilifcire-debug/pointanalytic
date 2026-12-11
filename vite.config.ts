import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const VERSAO = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(VERSAO) },
  plugins: [
    react(),
    // PWA só no app real; o preview (demo) roda como página simples
    ...(mode === "demo" ? [] : [VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.png", "apple-touch-icon.png", "logo.png", "offline.html"],
      manifest: {
        name: "Point Analytics",
        short_name: "Point Analytics",
        description: "Vendas, conferência e fechamento diário do Point do Ingresso.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#07111F",
        background_color: "#07111F",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // só assets versionados; respostas da /api nunca vão para o cache
        globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        globIgnores: ["**/pdf*.mjs", "**/pdf*.js"], // leitor de PDF só carrega em Importar
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/health/],
        runtimeCaching: [{
          urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
          handler: "CacheFirst",
          options: { cacheName: "fonts", expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
        }],
      },
    })]),
  ],
  resolve: {
    alias: {
      ...(mode === "demo" ? { "virtual:pwa-register/react": fileURLToPath(new URL("./src/lib/pwa-stub.ts", import.meta.url)) } : {}),
      "@api": fileURLToPath(new URL(mode === "demo" ? "./src/lib/api.demo.ts" : "./src/lib/api.ts", import.meta.url)),
    },
  },
}));
