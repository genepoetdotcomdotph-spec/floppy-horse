// Bundles the game.
//   node build.mjs          -> dist/index.html, one self-contained page for the full website (server/)
//   node build.mjs --gas    -> apps-script/ files for Google Apps Script, plus dist-gas/index.html to try it locally
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';

const GAS = process.argv.includes('--gas');
const CHUNK = 900 * 1024;   // Apps Script's editor copes better with several smaller files

const result = await build({
  entryPoints: ['client/main.js'],
  bundle: true, minify: true, format: 'iife', write: false,
  target: 'es2020', legalComments: 'none',
  define: { __GAS__: GAS ? 'true' : 'false' },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = (await Promise.all(['client/ui/screens.css', 'client/ui/typing-panel.css'].map(f => readFile(f, 'utf8')))).join('\n');
const template = await readFile('client/index.template.html', 'utf8');
const page = (cssPart, jsPart) => template.replace('/*__CSS__*/', () => cssPart).replace('/*__JS__*/', () => jsPart);

if (!GAS) {
  const html = page(css, js);
  await mkdir('dist', { recursive: true });
  await writeFile('dist/index.html', html);
  console.log(`dist/index.html ${(html.length / 1024 / 1024).toFixed(2)} MB`);
} else {
  // cut the code into pieces, never inside a two-part (surrogate) character
  const pieces = [];
  for (let at = 0; at < js.length;) {
    let end = Math.min(js.length, at + CHUNK);
    if (end < js.length && /[\uD800-\uDBFF]/.test(js[end - 1])) end--;
    pieces.push(js.slice(at, end));
    at = end;
  }
  const dir = 'apps-script';
  for (const f of await readdir(dir)) if (/^Game\d+\.html$/.test(f)) await rm(`${dir}/${f}`);
  await Promise.all(pieces.map((p, i) => writeFile(`${dir}/Game${i + 1}.html`, p)));
  await writeFile(`${dir}/Styles.html`, css);
  const includes = pieces.map((_, i) => `<?!= include('Game${i + 1}') ?>`).join('');
  const shell = page(`<?!= include('Styles') ?>`, includes)
    .replace('<head>', '<head>\n<base target="_top">');
  await writeFile(`${dir}/Index.html`, `<!-- Made by \`npm run build:gas\` — do not edit by hand. -->\n${shell}`);
  // the same page in one file, to try in a browser without Google (leaderboard is offline there)
  await mkdir('dist-gas', { recursive: true });
  await writeFile('dist-gas/index.html', page(css, js));
  console.log(`apps-script/: Index.html, Styles.html, ${pieces.map((p, i) => `Game${i + 1}.html ${(p.length / 1024).toFixed(0)} KB`).join(', ')}`);
}
