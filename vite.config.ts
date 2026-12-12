import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';

/**
 * Erzeugt beim Build den Service Worker aus src/sw-template.js und trägt
 * alle gebauten Dateien als Precache-Liste ein. So läuft die App nach dem
 * ersten Aufruf komplett offline.
 */
function serviceWorker(): Plugin {
  return {
    name: 'generate-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => f !== 'sw.js');
      const assets = ['./', ...files.map((f) => './' + f),
        './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
      const version = Date.now().toString(36);
      const template = readFileSync('src/sw-template.js', 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('__ASSETS__', JSON.stringify([...new Set(assets)], null, 2)),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker()],
});
