import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      devOptions: {
        enabled: true
      },
      manifest: {
        name: "Stones",
        short_name: "Stones",
        description: "Offline-first task, notes, planning, and workspace app.",
        theme_color: "#fff7e8",
        background_color: "#fff7e8",
        display: "standalone",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any"
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any"
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable"
          }
        ]
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest}"],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [
          /^\/rest\/v1/,
          /^\/auth\/v1/,
          /^\/storage\/v1/,
          /supabase/,
          /^\/privacy(?:\.html)?$/,
          /^\/terms(?:\.html)?$/,
          /^\/404(?:\.html)?$/,
          /^\/robots\.txt$/,
          /^\/sitemap\.xml$/
        ],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: "NetworkOnly"
          }
        ]
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("lucide-react")) return "icons";
          if (id.includes("react") || id.includes("react-dom")) return "react";
          if (id.includes("@supabase")) return "supabase";
          return "vendor";
        }
      }
    }
  },
  server: {
    port: 5173
  }
});
