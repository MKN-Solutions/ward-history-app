import { type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// GitHub Pages serves the app under /<repo>/; the deploy workflow sets BASE_PATH.
const base = process.env.BASE_PATH || '/';

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}Z`;
}
// "0.1.12+20261219.1921Z": the number people see (the deploy workflow sets APP_VERSION_NUMBER from its run
// number, so every deploy raises it), then the build time in UTC, shown in each phone's own time zone.
const APP_VERSION = `${process.env.APP_VERSION_NUMBER || process.env.npm_package_version || '0.1.0'}+${stamp()}`;

// The CSP goes in only at build time: the dev server needs inline HMR code and a websocket.
const CSP =
  "default-src 'self'; " +
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com https://www.googleapis.com; " +
  "img-src 'self' blob: data:; " +
  "style-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'none'";

function cspAndVersion(): Plugin {
  let outDir = 'dist';
  return {
    name: 'ward-history-csp-version',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml(html) {
      return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
    },
    closeBundle() {
      writeFileSync(resolve(outDir, 'version.json'), JSON.stringify({ version: APP_VERSION, builtAt: new Date().toISOString() }) + '\n');
    },
  };
}

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [
    vue(),
    cspAndVersion(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // Hand-written manifest in public/: it deliberately has no start_url, so
      // the ward's ?w= link survives Add to Home Screen.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testSetup.ts'],
  },
});
