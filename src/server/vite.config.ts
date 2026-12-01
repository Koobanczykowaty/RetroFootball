// Builds the online server (src/server/main.ts) into dist-server/main.js
// for Node. Dependencies (ws) stay external: they come from node_modules.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'src/server/main.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    rolldownOptions: {
      output: { entryFileNames: 'main.js' },
    },
  },
});
