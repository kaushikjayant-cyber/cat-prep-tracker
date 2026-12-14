import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

// Layering (plan: "Affected Apps / Libs" + review amendment 1):
//   src/domain  -> imports nothing from data/ui, no React/Dexie/date-fns.
//   engines     -> additionally no zod (only validation.ts and backup.ts may use it).
//   src/data    -> imports nothing from ui.
const noUpLayers = ['**/data/**', '**/ui/**', '**/sync/**']
const noFrameworks = ['react', 'react-dom', 'dexie', 'dexie-react-hooks', 'date-fns', 'recharts']

export default tseslint.config(
  { ignores: ['scripts', 'dist', 'coverage', 'dev-dist', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    ignores: ['src/domain/validation.ts', 'src/domain/backup.ts', 'src/domain/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [...noFrameworks, 'zod'], patterns: noUpLayers }],
    },
  },
  {
    files: ['src/domain/validation.ts', 'src/domain/backup.ts'],
    rules: { 'no-restricted-imports': ['error', { paths: noFrameworks, patterns: noUpLayers }] },
  },
  {
    files: ['src/data/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/ui/**'] }] },
  },
)
