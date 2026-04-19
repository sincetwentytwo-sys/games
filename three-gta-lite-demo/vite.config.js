import { defineConfig } from "vite";

// Sandbox-safe build settings:
// avoid esbuild minification subprocesses so verification can still run here.
export default defineConfig({
  build: {
    target: "esnext",
    minify: false,
    cssMinify: false,
  },
});
