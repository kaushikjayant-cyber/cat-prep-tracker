import { defineConfig } from 'vitest/config'

// Separate config so the integration test in supabase/tests is not part of `npm test`.
export default defineConfig({
  test: { include: ['supabase/tests/**/*.test.ts'], environment: 'node', globals: true },
})
