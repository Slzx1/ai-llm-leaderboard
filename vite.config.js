import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const staticHeadLinks = () => ({
  name: "static-head-links",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      const links = [
        '  <link rel="manifest" href="manifest.webmanifest" />',
        '  <link rel="icon" type="image/png" sizes="32x32" href="assets/favicon-32.png" />',
        '  <link rel="icon" type="image/png" sizes="256x256" href="assets/site-icon.png" />',
        '  <link rel="shortcut icon" href="favicon.ico" />',
        '  <link rel="apple-touch-icon" sizes="180x180" href="assets/apple-touch-icon.png" />',
      ].join("\n");
      return html.replace("<!-- STATIC_HEAD_LINKS -->", links);
    },
  },
});

export default defineConfig({
  base: "./",
  plugins: [react(), staticHeadLinks()],
  publicDir: false,
  build: {
    outDir: "dist",
    assetsDir: "app",
    emptyOutDir: true,
    sourcemap: false,
  },
});
