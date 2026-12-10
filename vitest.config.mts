import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.spec.ts', 'backend/**/*.spec.ts'],
    environment: 'node',
  },
});
