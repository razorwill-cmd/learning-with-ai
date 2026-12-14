import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'url';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const swCacheBustPlugin = () => ({
  name: 'lwa-sw-cache-bust',
  closeBundle() {
    const swPath = path.resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist/sw.js');
    if (!fs.existsSync(swPath)) return;
    const buildId = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const src = fs.readFileSync(swPath, 'utf8');
    fs.writeFileSync(swPath, src.replace(/__BUILD_ID__/g, buildId), 'utf8');
  },
});

export default defineConfig(() => {
    const projectRoot = fileURLToPath(new URL('.', import.meta.url));

    return {
      plugins: [swCacheBustPlugin()],
      resolve: {
        alias: {
          '@': projectRoot
        }
      },
      optimizeDeps: {
        include: [
          'react',
          'react-dom',
          'react-router-dom',
          'lucide-react',
          'clsx',
          'tailwind-merge',
          'class-variance-authority',
        ],
      },
      build: {
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (!id.includes('node_modules')) return;
              if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) return 'vendor-react';
              if (id.includes('/@radix-ui/')) return 'vendor-radix';
              if (id.includes('/recharts/') || id.includes('/d3-')) return 'vendor-charts';
              // Keep @shikijs/langs/* and mermaid diagram chunks dynamically split per language/diagram.
              if (id.includes('/jspdf/') || id.includes('/html2canvas/')) return 'vendor-pdf';
            },
          },
        },
      },
    };
});
