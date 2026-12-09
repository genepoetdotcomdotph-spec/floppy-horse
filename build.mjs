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
  const standalone = page(css, js);
  await writeFile('dist-gas/practice.html', standalone);
  // GitHub Pages: a window onto the Apps Script game when its link is in GAS_URL.txt, else the practice page
  const gasUrl = await appsScriptUrl();
  await writeFile('dist-gas/index.html', gasUrl ? windowPage(gasUrl) : standalone);
  console.log(gasUrl ? `dist-gas/index.html shows the Apps Script game at ${gasUrl}` : 'dist-gas/index.html is the practice-only game (no link in GAS_URL.txt)');
  console.log(`apps-script/: Index.html, Styles.html, ${pieces.map((p, i) => `Game${i + 1}.html ${(p.length / 1024).toFixed(0)} KB`).join(', ')}`);
}

// The first real line of GAS_URL.txt, if it is an Apps Script web-app link.
async function appsScriptUrl() {
  let text = '';
  try { text = await readFile('GAS_URL.txt', 'utf8'); } catch { return null; }
  const line = text.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#')) ?? '';
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(line) ? line : null;
}

// A page that fills the browser with the Apps Script game, so the address bar keeps showing this site.
function windowPage(url) {
  const head = template.slice(template.indexOf('<head>'), template.indexOf('<style>'));
  return `<!DOCTYPE html>
<html lang="en">
${head}<style>
html,body{margin:0;height:100%;background:#7ec850;overflow:hidden;font-family:system-ui,sans-serif}
iframe{position:fixed;inset:0;width:100%;height:100%;border:0}
#note{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);color:#fff;font-size:1.4rem;text-shadow:0 2px 6px #0006}
</style>
</head>
<body>
<div id="note">Saddling up the horses…</div>
<iframe id="game" src="${url}" title="Floppy Horse Typing Race" allow="autoplay; clipboard-write" referrerpolicy="no-referrer"></iframe>
<script>
const f = document.getElementById('game');
f.addEventListener('load', () => { document.getElementById('note').remove(); f.focus(); });
addEventListener('click', () => f.focus());
</script>
</body>
</html>
`;
}
