import { defineConfig } from 'vite'

// Discover the lazy imports before the first dive to avoid a dev server reload.
export default defineConfig(({ mode }) => ({
  optimizeDeps: {
    include: ['three', 'three/examples/jsm/geometries/RoundedBoxGeometry.js'],
  },
  // The offline export has no server to fetch a second chunk from.
  build:
    mode === 'standalone'
      ? {
          outDir: 'node_modules/.offline',
          rolldownOptions: { output: { codeSplitting: false } },
        }
      : {},
}))
