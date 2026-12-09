// Bundles the game.
//   node build.mjs          -> dist/index.html, one self-contained page for the full website (server/)
//   node build.mjs --gas    -> apps-script/ files for Google Apps Script, plus dist-gas/index.html to try it locally
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const GAS = process.argv.includes('--gas');
const CHUNK = 900 * 1024;   // Apps Script's editor copes better with several smaller files

const result = await build({
  entryPoints: ['client/main.js'],
  bundle: true, minify: true, format: 'iife', write: false,
  target: 'es2020', legalComments: 'none',
  define: { __GAS__: GAS ? 'true' : 'false' },
  loader: { '.mp3': 'dataurl' },   // the neigh and the cheer ride inside the game code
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
  // GitHub Pages: a small page that downloads the game code from GitHub (fast, and kept by the browser
  // for the next visit) and sends only the leaderboard calls to the Apps Script link in GAS_URL.txt
  const gasUrl = await appsScriptUrl();
  await writeFile('dist-gas/game.js', js);
  await writeFile('dist-gas/index.html', fastPage(css, js, gasUrl));
  console.log(gasUrl ? `dist-gas/index.html: the game from GitHub, leaderboard at ${gasUrl}` : 'dist-gas/index.html: the game from GitHub, no leaderboard (no link in GAS_URL.txt)');
  console.log(`apps-script/: Index.html, Styles.html, ${pieces.map((p, i) => `Game${i + 1}.html ${(p.length / 1024).toFixed(0)} KB`).join(', ')}`);
}

// The first real line of GAS_URL.txt, if it is an Apps Script web-app link.
async function appsScriptUrl() {
  let text = '';
  try { text = await readFile('GAS_URL.txt', 'utf8'); } catch { return null; }
  const line = text.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#')) ?? '';
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(line) ? line : null;
}

// The GitHub Pages front door: the game's styles and a little loader that fetches game.js with a progress
// count, then runs it. FH_API tells the game where the leaderboard lives (empty: practice only).
function fastPage(css, js, api) {
  const v = createHash('sha1').update(js).digest('hex').slice(0, 10);   // new code, new address: no stale copies
  const size = Buffer.byteLength(js, 'utf8');
  const loader = `<script>
window.FH_API = ${JSON.stringify(api || '')};
(function () {
  var src = 'game.js?v=${v}', SIZE = ${size}, el = document.getElementById('loading'), base = el.textContent;
  function run(url) { var s = document.createElement('script'); s.src = url; document.body.appendChild(s); }
  if (!window.fetch || !window.ReadableStream || !window.Blob || !window.URL) return run(src);
  fetch(src).then(function (r) {
    if (!r.ok || !r.body) throw new Error('http ' + r.status);
    var reader = r.body.getReader(), parts = [], got = 0;
    return (function pump() {
      return reader.read().then(function (x) {
        if (x.done) return new Blob(parts, { type: 'text/javascript' });
        parts.push(x.value); got += x.value.length;
        el.textContent = base + ' ' + Math.min(99, Math.floor(got * 100 / SIZE)) + '%';
        return pump();
      });
    })();
  }).then(function (blob) { el.textContent = base; run(URL.createObjectURL(blob)); }, function () { el.textContent = base; run(src); });
})();
</script>`;
  return page(css, '').replace('<script></script>', () => loader);
}
