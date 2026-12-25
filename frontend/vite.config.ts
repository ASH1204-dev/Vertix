import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Avoid a first-export dependency optimization reload discarding an in-memory deck.
  optimizeDeps: { include: ['pdf-lib', 'pptxgenjs'] },
  test: { include: ['tests/**/*.unit.ts'] },
})
