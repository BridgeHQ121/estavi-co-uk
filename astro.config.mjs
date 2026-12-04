// @ts-check
import { defineConfig } from 'astro/config';
import { rehypeAccessibleBlocks } from './src/lib/rehype-accessible-blocks.mjs';

export default defineConfig({
  site: 'https://estavi.co.uk',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Never inline CSS: the Content-Security-Policy has no 'unsafe-inline' for styles.
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
  compressHTML: true,
  prefetch: false,
  markdown: {
    // Prism emits classes only (no inline style attributes), which keeps the strict CSP intact.
    syntaxHighlight: 'prism',
    rehypePlugins: [rehypeAccessibleBlocks],
  },
  vite: {
    build: {
      // Never inline scripts, fonts or images as data: URIs or inline <script> blocks.
      assetsInlineLimit: 0,
    },
  },
});
