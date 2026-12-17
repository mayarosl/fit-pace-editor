import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import prettier from 'eslint-config-prettier/flat'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['dist/**']),
  js.configs.recommended,
  {
    files: ['**/*.{ts,vue}'],
    extends: [tseslint.configs.recommended],
  },
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    files: ['src/**/*.{js,ts,vue}'],
    languageOptions: { globals: globals.browser },
    rules: { 'no-console': 'warn' },
  },
  {
    files: ['*.{js,mjs,ts}'],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    rules: {
      'no-duplicate-imports': 'error',
      'no-eval': 'error',
      'dot-notation': 'error',
      complexity: ['error', { max: 6 }],
      'no-lone-blocks': 'error',
      'no-implicit-coercion': 'error',
      'max-lines': [
        'warn',
        { max: 350, skipBlankLines: true, skipComments: true },
      ],
      'max-depth': ['error', 3],
      'max-nested-callbacks': ['error', 6],
      'max-params': ['error', 3],
      'max-statements': ['error', 20],
      'no-nested-ternary': 'error',
      'no-unneeded-ternary': 'error',
      'no-self-compare': 'error',
      'prefer-destructuring': [
        'warn',
        {
          VariableDeclarator: { array: false, object: true },
          AssignmentExpression: { array: false, object: false },
        },
      ],
    },
  },
  prettier,
])
