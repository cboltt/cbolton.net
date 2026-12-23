import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { htmlPrerender } from "vite-plugin-html-prerender";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    htmlPrerender({
      staticDir: new URL("dist", import.meta.url).pathname,
      routes: ["/"],
    }),
  ],
});
