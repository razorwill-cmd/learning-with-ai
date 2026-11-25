import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'url';

export default defineConfig(() => {
    const projectRoot = fileURLToPath(new URL('.', import.meta.url));

    return {
      resolve: {
        alias: {
          '@': projectRoot
        }
      }
    };
});
