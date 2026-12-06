import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative base so the static bundle works from any host or sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
