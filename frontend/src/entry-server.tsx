import { Writable } from 'node:stream';
import { StrictMode } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import type { HelmetServerState } from 'react-helmet-async';
import { AppLayout, AppProviders } from './App';
import { POSTS } from './research/posts';

// Pages whose text is the same for every visitor; live pages still load in the browser
export const PRERENDER_ROUTES = [
  '/research',
  ...POSTS.map(post => `/research/${post.slug}`),
  '/methodology',
  '/help',
  '/about',
];

export interface Rendered {
  html: string;
  head: string;
}

export function render(url: string): Promise<Rendered> {
  const helmetContext: { helmet?: HelmetServerState } = {};
  // No network at build time: pages that query the API render their loading state, as on a first visit
  const client = new ApolloClient({ ssrMode: true, link: ApolloLink.empty(), cache: new InMemoryCache() });

  return new Promise((resolve, reject) => {
    let html = '';
    const sink = new Writable({
      write(chunk, _encoding, done) {
        html += chunk.toString();
        done();
      },
    });
    sink.on('finish', () => {
      const helmet = helmetContext.helmet!;
      const head = [helmet.title, helmet.meta, helmet.link, helmet.script].map(part => part.toString()).join('\n');
      resolve({ html, head });
    });

    const stream = renderToPipeableStream(
      <StrictMode>
        <AppProviders client={client} helmetContext={helmetContext}>
          <StaticRouter location={url}>
            <AppLayout />
          </StaticRouter>
        </AppProviders>
      </StrictMode>,
      {
        // Wait for the lazily loaded post bodies and Methodology, so the HTML holds their text
        onAllReady: () => stream.pipe(sink),
        onShellError: reject,
        onError: reject,
      }
    );
  });
}
