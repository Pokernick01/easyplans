import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  // Tests run plain modules and read the stylesheet as text, so they skip both.
  plugins: process.env.VITEST ? [] : [react(), tailwindcss()],
  optimizeDeps: {
    include: ['three', 'three/addons/controls/OrbitControls.js', 'three/addons/controls/TransformControls.js', 'three/addons/loaders/GLTFLoader.js', 'three/addons/geometries/RoundedBoxGeometry.js'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          if (/\/node_modules\/(polygon-clipping|robust-predicates|splaytree)\//.test(id)) return 'floor-geometry';
        },
      },
    },
  },
  test: {
    // Stylesheets are blank in tests unless asked for; one test reads them.
    css: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
