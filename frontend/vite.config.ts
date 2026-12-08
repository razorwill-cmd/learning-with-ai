import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'url';

export default defineConfig(() => {
    const projectRoot = fileURLToPath(new URL('.', import.meta.url));
    // Set only by scripts/dev.sh: a running copy of the app whose /api the hot-reload dev server passes calls to.
    // The production build never reads it.
    const api = process.env.LWA_DEV_API;

    return {
      resolve: {
        alias: {
          '@': projectRoot
        }
      },
      ...(api && {
        server: {
          host: '127.0.0.1',
          strictPort: true,
          // Host stays the dev server's, so the session cookie is stored for it; streams (SSE) pass straight through.
          proxy: { '/api': { target: api, changeOrigin: false } }
        }
      })
    };
});
