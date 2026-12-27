// Writes dist/<route>.html for each page in PRERENDER_ROUTES, so search engines and link previews get the page's own
// title, description, canonical and text without running JavaScript. CloudFront serves /research as research.html.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const { render, PRERENDER_ROUTES, sitemapEntries } = await import(join(root, 'dist-server', 'entry-server.js'));

const template = await readFile(join(dist, 'index.html'), 'utf8');
const headStart = template.indexOf('<!--page-head-->');
const headEnd = template.indexOf('<!--/page-head-->');
if (headStart < 0 || headEnd < 0 || !template.includes('<div id="root"></div>')) {
  throw new Error('dist/index.html is missing the page-head markers or the empty root');
}

// The formula styles live in the shared Formula chunk (manifest key _Formula-<hash>.js), loaded with the pages that
// use KaTeX
const manifest = JSON.parse(await readFile(join(dist, '.vite', 'manifest.json'), 'utf8'));
const formulaCss = Object.entries(manifest)
  .filter(([key, chunk]) => key.startsWith('_Formula-') && chunk.file.endsWith('.js'))
  .flatMap(([, chunk]) => chunk.css ?? []);
if (!formulaCss.length) throw new Error('No CSS found for the Formula chunk in the build manifest');
const formulaLinks = formulaCss.map(file => `<link rel="stylesheet" href="/${file}">`).join('\n');

for (const route of PRERENDER_ROUTES) {
  const { html, head } = await render(route);
  // Checked here rather than in the unit tests, which would otherwise load every page and count it in coverage
  const canonicals = [...head.matchAll(/rel="canonical" href="([^"]*)"/g)].map(m => m[1]);
  if (canonicals.length !== 1 || canonicals[0] !== `https://cryptoquantlab.com${route}`) {
    throw new Error(`${route} rendered with canonical links ${JSON.stringify(canonicals)}`);
  }
  const words = html.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (words < 100) throw new Error(`${route} rendered only ${words} words`);
  const styles = html.includes('class="katex') ? `\n${formulaLinks}` : '';
  const page =
    template.slice(0, headStart) +
    head +
    styles +
    template.slice(headEnd + '<!--/page-head-->'.length).replace('<div id="root"></div>', `<div id="root">${html}</div>`);
  const file = join(dist, `${route}.html`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page);
  console.log(`prerendered ${route} -> dist${route}.html (${Math.round(page.length / 1024)} kB)`);
}

const urls = sitemapEntries()
  .map(({ loc, lastmod }) => `  <url>\n    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n  </url>`)
  .join('\n');
await writeFile(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
);
console.log(`wrote dist/sitemap.xml (${sitemapEntries().length} URLs)`);

// The manifest is only needed here; it would otherwise be published with the site
await rm(join(dist, '.vite'), { recursive: true });
