import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRERENDER_ROUTES, sitemapEntries } from './prerenderRoutes';
import { POSTS } from './research/posts';

// Rendering each page is checked by scripts/prerender.mjs during the build, which fails on a missing or wrong
// canonical or a page without text
describe('prerender', () => {
  it('covers every research post', () => {
    for (const post of POSTS) expect(PRERENDER_ROUTES).toContain(`/research/${post.slug}`);
  });

  it('lists every prerendered page in the sitemap, dated only where the date is known', () => {
    const entries = new Map(sitemapEntries().map(entry => [entry.loc.replace('https://cryptoquantlab.com', ''), entry.lastmod]));
    for (const route of PRERENDER_ROUTES) expect(entries.has(route)).toBe(true);
    for (const post of POSTS) expect(entries.get(`/research/${post.slug}`)).toBe(post.updated ?? post.date);
    expect(entries.get('/research')).toBe('2026-12-08');
    expect(entries.get('/')).toBeUndefined();
    expect(entries.has('/login')).toBe(false);
  });

  it('leaves the shared index.html without a canonical, since every other route is served from it', () => {
    const template = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
    expect(template).not.toContain('rel="canonical"');
    expect(template).toContain('<!--page-head-->');
    expect(template).toContain('<!--/page-head-->');
  });
});

// The CloudFront viewer-request function decides which of these files a request gets
describe('CloudFront routing', () => {
  const code = readFileSync(join(__dirname, '..', '..', 'infrastructure', 'terraform', 'modules', 'frontend_cdn', 'www_redirect.js'), 'utf8');
  const handler = new Function(`${code}; return handler;`)() as (event: unknown) => { uri?: string; statusCode?: number; headers?: { location: { value: string } } };
  const request = (uri: string, host = 'cryptoquantlab.com', querystring = {}) =>
    handler({ request: { uri, headers: { host: { value: host } }, querystring } });

  it('sends a path without an extension to its prerendered file', () => {
    expect(request('/research').uri).toBe('/research.html');
    expect(request('/research/').uri).toBe('/research.html');
    expect(request('/research/moving-average-crossovers').uri).toBe('/research/moving-average-crossovers.html');
    // No such file, so S3's 403 falls back to index.html
    expect(request('/crypto/BTC').uri).toBe('/crypto/BTC.html');
  });

  it('leaves the root and files alone', () => {
    expect(request('/').uri).toBe('/');
    expect(request('/assets/index-abc.js').uri).toBe('/assets/index-abc.js');
    expect(request('/sitemap.xml').uri).toBe('/sitemap.xml');
  });

  it('still redirects www to the bare domain, keeping the original path', () => {
    const response = request('/research', 'www.cryptoquantlab.com', { ref: { value: 'x' } });
    expect(response.statusCode).toBe(301);
    expect(response.headers!.location.value).toBe('https://cryptoquantlab.com/research?ref=x');
  });
});
