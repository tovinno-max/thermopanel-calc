import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/** Project site on GitHub Pages. v2 is the root; v1 is the archive under /v1/. */
const SITE_BASE = '/thermopanel-calc';
const V1_BASE = `${SITE_BASE}/v1/`;

const v2Files = ['index.html', 'styles.css', 'app.js', 'layout.js', 'favicon.svg'];

const v2Types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function redirectHtml(): string {
  const target = `${SITE_BASE}/`;
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Раскладка термопанелей</title>
    <link rel="canonical" href="${target}" />
    <meta http-equiv="refresh" content="0; url=${target}" />
    <script>location.replace(${JSON.stringify(target)} + location.search + location.hash);</script>
  </head>
  <body>
    <p><a href="${target}">Раскладка термопанелей</a></p>
  </body>
</html>
`;
}

function serveV2(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) {
  const raw = req.url ?? '/';
  const queryAt = raw.indexOf('?');
  const path = queryAt === -1 ? raw : raw.slice(0, queryAt);
  const search = queryAt === -1 ? '' : raw.slice(queryAt);

  if (path === `${SITE_BASE}/v2` || path === `${SITE_BASE}/v2/` || path === `${SITE_BASE}/v2/index.html`) {
    res.statusCode = 302;
    res.setHeader('Location', `${SITE_BASE}/${search}`);
    res.end();
    return;
  }

  let fileName: string | null = null;
  if (path === SITE_BASE || path === `${SITE_BASE}/` || path === `${SITE_BASE}/index.html`) {
    fileName = 'index.html';
  } else if (path.startsWith(`${SITE_BASE}/`)) {
    const name = path.slice(SITE_BASE.length + 1);
    if (v2Files.includes(name)) fileName = name;
  }
  if (!fileName) {
    next();
    return;
  }

  const ext = fileName.slice(fileName.lastIndexOf('.'));
  res.setHeader('Content-Type', v2Types[ext] ?? 'application/octet-stream');
  res.end(readFileSync(resolve('v2', fileName)));
}

/**
 * Vite builds the v1 archive into dist/v1. This plugin serves the v2 app at the
 * site root in dev, and after the build places that same app at dist/ plus a
 * redirect from dist/v2/ so old /v2/ links keep working.
 */
function publishSite(): Plugin {
  return {
    name: 'publish-site',
    configureServer(server) {
      server.middlewares.use(serveV2);
    },
    closeBundle() {
      const dist = resolve('dist');
      for (const entry of readdirSync(dist)) {
        if (entry === 'v1') continue;
        rmSync(resolve(dist, entry), { recursive: true, force: true });
      }
      for (const file of v2Files) cpSync(resolve('v2', file), resolve(dist, file));
      const redirectDir = resolve(dist, 'v2');
      mkdirSync(redirectDir, { recursive: true });
      writeFileSync(resolve(redirectDir, 'index.html'), redirectHtml());
    },
  };
}

export default defineConfig({
  base: V1_BASE,
  build: {
    outDir: 'dist/v1',
    emptyOutDir: true,
  },
  plugins: [react(), publishSite()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
