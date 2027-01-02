import { POSTS } from './research/posts';

// Pages whose text is the same for every visitor; live pages still load in the browser
export const PRERENDER_ROUTES = [
  '/research',
  ...POSTS.map(post => `/research/${post.slug}`),
  '/methodology',
  '/help',
  '/about',
];

const TOP_COINS = ['BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'XRP', 'ADA', 'AVAX', 'DOGE', 'DOT'];

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

// lastmod only where the date is known. Search engines ignore it once a sitemap's dates prove wrong, and the live
// pages change every day.
export function sitemapEntries(): SitemapEntry[] {
  const postDates = new Map(POSTS.map(post => [`/research/${post.slug}`, post.updated ?? post.date]));
  const newestPost = [...postDates.values()].sort().at(-1);
  const routes = ['/', '/markets', '/portfolio', '/portfolios', '/ask', ...PRERENDER_ROUTES, ...TOP_COINS.map(symbol => `/crypto/${symbol}`)];
  return routes.map(route => ({
    loc: `https://cryptoquantlab.com${route}`,
    lastmod: route === '/research' ? newestPost : postDates.get(route),
  }));
}
