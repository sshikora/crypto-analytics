import { POSTS } from './research/posts';

// Pages whose text is the same for every visitor; live pages still load in the browser
export const PRERENDER_ROUTES = [
  '/research',
  ...POSTS.map(post => `/research/${post.slug}`),
  '/methodology',
  '/help',
  '/about',
];
