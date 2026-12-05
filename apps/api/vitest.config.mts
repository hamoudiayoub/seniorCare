import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is required so that decorator metadata is emitted (NestJS dependency injection).
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.e2e.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: 'forks',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/database/seed.ts', 'src/database/migrate.ts', 'src/**/*.test.ts'],
    },
  },
});
