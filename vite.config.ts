import path from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'

const isTest = Boolean(process.env.VITEST)

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    react(),
    // Electron's renderer crypto polyfill breaks Node `crypto` under Vitest.
    ...(isTest
      ? []
      : [
          electron([
            {
              entry: 'electron/main.ts',
              vite: {
                build: {
                  outDir: 'dist-electron',
                  rollupOptions: {
                    external: ['ffmpeg-static', 'electron-updater', 'sharp', 'yazl'],
                    output: {
                      entryFileNames: 'main.js',
                    },
                  },
                },
              },
            },
            {
              entry: 'electron/preload.ts',
              onstart(args) {
                args.reload()
              },
              vite: {
                build: {
                  outDir: 'dist-electron',
                  rollupOptions: {
                    output: {
                      format: 'cjs',
                      entryFileNames: 'preload.cjs',
                      // Electron preloads are loaded as CJS; .mjs would break require().
                    },
                  },
                },
              },
            },
            {
              entry: 'electron/parserPreload.ts',
              onstart(args) {
                args.reload()
              },
              vite: {
                build: {
                  outDir: 'dist-electron',
                  rollupOptions: {
                    output: {
                      format: 'cjs',
                      entryFileNames: 'parserPreload.cjs',
                    },
                  },
                },
              },
            },
          ]),
          renderer(),
        ]),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        parser: path.resolve(__dirname, 'parser.html'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'electron/**/*.test.ts'],
  },
})
