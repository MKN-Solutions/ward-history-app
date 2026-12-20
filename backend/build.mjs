// Bundles src/*.ts into one Apps Script file. Apps Script has no modules and
// finds doGet/doPost/menu handlers by global function name, so the bundle is
// an IIFE exposing `WardApp`, followed by plain top-level stubs.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ENTRY_POINTS = ['doGet', 'doPost', 'onEdit', 'onOpen', 'wardAppSetup', 'wardAppGetLink', 'wardAppSetUrl', 'wardAppUpdateHelp'];

mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'WardApp',
  target: 'es2019',
  outfile: 'dist/Code.js',
  legalComments: 'none',
});
const stubs = ENTRY_POINTS.map((n) => `function ${n}(e) { return WardApp.${n}(e); }`).join('\n');
writeFileSync('dist/Code.js', readFileSync('dist/Code.js', 'utf8') + '\n' + stubs + '\n');
copyFileSync('appsscript.json', 'dist/appsscript.json');
console.log('dist/Code.js + dist/appsscript.json ready');
