// Bundles the game into one self-contained dist/index.html.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const result = await build({
  entryPoints: ['client/main.js'],
  bundle: true, minify: true, format: 'iife', write: false,
  target: 'es2020', legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = (await Promise.all(['client/ui/screens.css', 'client/ui/typing-panel.css'].map(f => readFile(f, 'utf8')))).join('\n');
const template = await readFile('client/index.template.html', 'utf8');
const html = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log(`dist/index.html ${(html.length / 1024 / 1024).toFixed(2)} MB`);
