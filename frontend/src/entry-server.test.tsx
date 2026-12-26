// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRERENDER_ROUTES, render } from './entry-server';
import { POSTS } from './research/posts';

describe('prerender', () => {
  it('covers every research post', () => {
    for (const post of POSTS) expect(PRERENDER_ROUTES).toContain(`/research/${post.slug}`);
  });

  it("renders a post with its own head tags and its text, not the homepage's", async () => {
    const { html, head } = await render('/research/moving-average-crossovers');
    expect(head).toContain('<title data-rh="true">Do Moving-Average Crossovers Time Crypto? | CryptoQuantLab</title>');
    expect(head).toContain('rel="canonical" href="https://cryptoquantlab.com/research/moving-average-crossovers"');
    expect(head.match(/rel="canonical"/g)).toHaveLength(1);
    expect(html).toContain('Why the best backtest lies');
  }, 20_000);

  it('gives every prerendered page a canonical for its own address', async () => {
    for (const route of PRERENDER_ROUTES) {
      const { head } = await render(route);
      expect(head).toContain(`rel="canonical" href="https://cryptoquantlab.com${route}"`);
    }
  }, 60_000);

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
