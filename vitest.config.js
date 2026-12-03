import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { globals: true, include: ['tests/sim/**/*.test.js', 'tests/input/**/*.test.js'], testTimeout: 120000 } });
