import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const v2Files = ['index.html', 'styles.css', 'app.js', 'layout.js', 'favicon.svg'];

/** GitHub Pages publishes dist/. v2 stays a static folder and is copied beside the v1 build. */
function copyV2() {
  return {
    name: 'copy-v2',
    closeBundle() {
      const dest = resolve('dist/v2');
      mkdirSync(dest, { recursive: true });
      for (const file of v2Files) cpSync(resolve('v2', file), resolve(dest, file));
    },
  };
}

export default defineConfig({
  base: '/thermopanel-calc/',
  plugins: [react(), copyV2()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
