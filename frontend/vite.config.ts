import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// A Vercel upload must never ship the local adapter or a privileged key.
function validateHostedBuild() {
  const env = process.env
  if (env.VERCEL !== '1') return
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
  let publicKey = /^sb_publishable_[\w-]+$/.test(key)
  if (!publicKey && key.split('.').length === 3) {
    try {
      publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'
    } catch { publicKey = false }
  }
  if (!publicKey || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(env.VITE_SUPABASE_URL ?? '')) {
    throw new Error('Configure the public Supabase URL and publishable key in Vercel.')
  }
  if (env.VITE_WORKSPACE_MODE !== 'online' ||
      !/^https:\/\/(?:[\w-]+\.)+[a-z]{2,}\/api\/v1$/i.test(env.VITE_API_BASE_URL ?? '')) {
    throw new Error('Set online mode and a public HTTPS API ending in /api/v1 for this deployment.')
  }
}

export default defineConfig({
  plugins: [
    { name: 'vertix-hosted-settings', apply: 'build', config: validateHostedBuild },
    react(),
    tailwindcss(),
  ],
  // Avoid a first-export dependency optimization reload discarding an in-memory deck.
  optimizeDeps: { include: ['pdf-lib', 'pptxgenjs'] },
  test: { include: ['tests/**/*.unit.ts'] },
})
