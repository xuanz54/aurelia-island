import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs let the built site live at any path — GitHub Pages
  // project sites (https://<user>.github.io/aurelia-island/) included.
  base: './',
  build: {
    // The static build is committed to docs/ and served by GitHub Pages.
    outDir: 'docs',
    emptyOutDir: true,
    // Three.js is ~600 kB minified on its own; the scene ships as one entry
    // chunk on purpose so the island is interactive after a single download.
    chunkSizeWarningLimit: 800,
  },
});
