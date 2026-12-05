import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import * as esbuild from 'esbuild';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/** GitHub Pages project path. The calculator itself uses relative URLs. */
const SITE_BASE = '/thermopanel-calc';
const V1_BASE = `${SITE_BASE}/v1/`;

const rootFiles = ['index.html', 'styles.css', 'app.js', 'layout.js', 'labels.js', 'steps.js', 'favicon.svg'];

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

/** Old /v2/ and /test/ addresses. Relative, so a copied dist/ still resolves. */
function redirectHtml(): string {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Раскладка термопанелей</title>
    <link rel="canonical" href="../" />
    <meta http-equiv="refresh" content="0; url=../" />
    <script>
      const next = new URL('..', location.href);
      next.search = location.search;
      next.hash = location.hash;
      location.replace(next.href);
    </script>
  </head>
  <body>
    <p><a href="../">Раскладка термопанелей</a></p>
  </body>
</html>
`;
}

function splitUrl(raw: string) {
  const queryAt = raw.indexOf('?');
  return {
    path: queryAt === -1 ? raw : raw.slice(0, queryAt),
    search: queryAt === -1 ? '' : raw.slice(queryAt),
  };
}

let pdfBundleTask: Promise<Uint8Array> | null = null;

function pdfBundle() {
  if (!pdfBundleTask) {
    pdfBundleTask = esbuild
      .build({
        absWorkingDir: resolve('.'),
        entryPoints: [resolve('v2/pdf-boot.mjs')],
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: 'es2022',
        minify: true,
        write: false,
        legalComments: 'none',
        define: {
          __NOTO_SANS_BASE64__: JSON.stringify(
            readFileSync(resolve('v2/fonts/NotoSans-Regular.ttf')).toString('base64'),
          ),
        },
      })
      .then((result) => result.outputFiles[0].contents)
      .catch((error: unknown) => {
        pdfBundleTask = null;
        throw error;
      });
  }
  return pdfBundleTask;
}

function send(res: ServerResponse, body: string | Uint8Array, type: string) {
  res.setHeader('Content-Type', type);
  res.end(body);
}

/**
 * Vite builds the v1 archive into dist/v1. The calculator from v2/ is copied to
 * dist/ with relative asset paths. /v2/ and /test/ redirect to that root.
 */
function publishSite(): Plugin {
  return {
    name: 'publish-site',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void serveRequest(req, res, next);
      });
    },
    async closeBundle() {
      const dist = resolve('dist');
      for (const entry of readdirSync(dist)) {
        if (entry === 'v1') continue;
        rmSync(resolve(dist, entry), { recursive: true, force: true });
      }
      for (const file of rootFiles) cpSync(resolve('v2', file), resolve(dist, file));
      cpSync(resolve('v2/fonts/OFL.txt'), resolve(dist, 'OFL.txt'));
      writeFileSync(resolve(dist, 'pdf.js'), await pdfBundle());
      for (const folder of ['v2', 'test']) {
        const dir = resolve(dist, folder);
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, 'index.html'), redirectHtml());
      }
    },
  };
}

async function serveRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) {
  const { path, search } = splitUrl(req.url ?? '/');
  if (isRedirect(path)) {
    res.statusCode = 302;
    res.setHeader('Location', `${SITE_BASE}/${search}`);
    res.end();
    return;
  }
  if (path === `${SITE_BASE}/pdf.js`) {
    try {
      send(res, await pdfBundle(), types['.js']);
    } catch (error) {
      next(error);
    }
    return;
  }
  const asset = rootAsset(path);
  if (asset) {
    send(res, asset.body, asset.type);
    return;
  }
  next();
}

function isRedirect(path: string) {
  return ['/v2', '/v2/', '/v2/index.html', '/test', '/test/', '/test/index.html'].some(
    (suffix) => path === `${SITE_BASE}${suffix}`,
  );
}

function rootAsset(path: string): { body: string; type: string } | null {
  if (path === SITE_BASE || path === `${SITE_BASE}/` || path === `${SITE_BASE}/index.html`) {
    return { body: readFileSync(resolve('v2/index.html'), 'utf8'), type: types['.html'] };
  }
  if (path === `${SITE_BASE}/OFL.txt`) {
    return { body: readFileSync(resolve('v2/fonts/OFL.txt'), 'utf8'), type: types['.txt'] };
  }
  if (!path.startsWith(`${SITE_BASE}/`)) return null;
  const name = path.slice(SITE_BASE.length + 1);
  if (!rootFiles.includes(name)) return null;
  const ext = name.slice(name.lastIndexOf('.'));
  return { body: readFileSync(resolve('v2', name), 'utf8'), type: types[ext] ?? 'application/octet-stream' };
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
