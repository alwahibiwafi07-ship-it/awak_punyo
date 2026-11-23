import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  //generated dibuat otomatis oleh prisma, gak perlu dicek
  globalIgnores(['generated']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      //declare global namespace Express dipakai buat nambah req.user
      '@typescript-eslint/no-namespace': ['error', {allowDeclarations: true}],
      //_next wajib ada di error handler express walaupun gak dipakai
      '@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern: '^_'}],
    },
  },
])
