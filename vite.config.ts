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
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        parser: path.resolve(__dirname, 'parser.html'),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/three/examples/')) return 'vendor-three-extras'
          if (id.includes('/three/') || id.includes('/three-mesh-bvh/')) return 'vendor-three'
          if (id.includes('/@react-three/')) return 'vendor-r3f'
          if (id.includes('/@mui/x-date-pickers/') || id.includes('/dayjs/')) {
            return 'vendor-date-pickers'
          }
          if (id.includes('/@mui/') || id.includes('/@emotion/')) return 'vendor-mui'
          if (id.includes('/marked/') || id.includes('/dompurify/')) return 'vendor-markdown'
          if (id.includes('/meshoptimizer/')) return 'vendor-meshopt'
          if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) {
            return 'vendor-react'
          }
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'electron/**/*.test.ts'],
  },
})
