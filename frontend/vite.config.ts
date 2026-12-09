import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'url';

export default defineConfig(() => {
    const projectRoot = fileURLToPath(new URL('.', import.meta.url));

    return {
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
