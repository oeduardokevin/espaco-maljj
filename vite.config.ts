import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Chaves do Supabase vêm só do .env.local (local) ou das variáveis da Vercel.
export default defineConfig({
  server: {
    host: "::",
    port: 8080,
    strictPort: true,
    hmr: { overlay: false },
  },
  preview: { port: 8080 },
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "@tanstack/react-query"],
  },
  build: {
    target: "es2020",
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          supabase: ["@supabase/supabase-js"],
          motion: ["framer-motion"],
        },
      },
    },
  },
});
