// ESLint flat config (ESLint 10 + typescript-eslint). Prettier owns formatting; ESLint only checks code quality.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cdk.out/**',
      'data/**',
      'sagemaker/**',
      'server/prompts/**',
      '**/*.d.ts',
      'scripts/motion-p0/**',
      'server/motion-styles/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off', // used widely where we handle external JSON / SDK shapes
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'warn',
    },
  },
  {
    files: [
      'server/**/*.{ts,mjs,js}',
      'agentcore/**/*.{ts,mjs,js}',
      'render/**/*.mjs',
      'scripts/**/*.{js,mjs}',
      'shared/**/*.ts',
      'deploy/cdk/**/*.ts',
      'e2e/**/*.{ts,mjs}',
      '*.js',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Entry and provider/hook modules are exempt from the Fast Refresh component rule
    files: ['web/src/main.tsx', 'web/src/lib/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  prettier,
);
