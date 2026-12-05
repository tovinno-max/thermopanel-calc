import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import * as esbuild from 'esbuild';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/** Project site on GitHub Pages. v2 is the root; v1 is the archive under /v1/. */
const SITE_BASE = '/thermopanel-calc';
const V1_BASE = `${SITE_BASE}/v1/`;

const v2Files = ['index.html', 'styles.css', 'app.js', 'layout.js', 'favicon.svg'];

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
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

function splitUrl(raw: string) {
  const queryAt = raw.indexOf('?');
  return {
    path: queryAt === -1 ? raw : raw.slice(0, queryAt),
    search: queryAt === -1 ? '' : raw.slice(queryAt),
  };
}

/** v2/app.js plus the trial hook. The root copy stays the untouched v2 file. */
function testAppSource() {
  return `${readFileSync(resolve('v2/app.js'), 'utf8')}\n${readFileSync(resolve('test/hook.js'), 'utf8')}`;
}

let pdfBundleTask: Promise<Uint8Array> | null = null;

function pdfBundle() {
  if (!pdfBundleTask) {
    pdfBundleTask = esbuild
      .build({
        absWorkingDir: resolve('.'),
        entryPoints: [resolve('test/pdf-boot.mjs')],
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: 'es2022',
        minify: true,
        write: false,
        legalComments: 'none',
        define: {
          __NOTO_SANS_BASE64__: JSON.stringify(
            readFileSync(resolve('test/fonts/NotoSans-Regular.ttf')).toString('base64'),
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
 * Vite builds the v1 archive into dist/v1. This plugin serves the v2 app at the
 * site root in dev, and after the build places that same app at dist/ plus a
 * redirect from dist/v2/. The trial page is assembled into dist/test/ from v2
 * plus test/, so the root files stay byte-for-byte copies of v2/.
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
      for (const file of v2Files) cpSync(resolve('v2', file), resolve(dist, file));
      const redirectDir = resolve(dist, 'v2');
      mkdirSync(redirectDir, { recursive: true });
      writeFileSync(resolve(redirectDir, 'index.html'), redirectHtml());
      publishTest(dist);
      writeFileSync(resolve(dist, 'test/pdf.js'), await pdfBundle());
    },
  };
}

function publishTest(dist: string) {
  const dest = resolve(dist, 'test');
  mkdirSync(dest, { recursive: true });
  cpSync(resolve('test/index.html'), resolve(dest, 'index.html'));
  cpSync(resolve('test/test.css'), resolve(dest, 'test.css'));
  cpSync(resolve('v2/layout.js'), resolve(dest, 'layout.js'));
  cpSync(resolve('v2/favicon.svg'), resolve(dest, 'favicon.svg'));
  cpSync(resolve('test/fonts/OFL.txt'), resolve(dest, 'OFL.txt'));
  cpSync(resolve('test/labels.mjs'), resolve(dest, 'labels.js'));
  cpSync(resolve('test/steps.mjs'), resolve(dest, 'steps.js'));
  writeFileSync(resolve(dest, 'app.js'), testAppSource());
}

async function serveRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) {
  const { path, search } = splitUrl(req.url ?? '/');
  if (path === `${SITE_BASE}/test`) {
    res.statusCode = 302;
    res.setHeader('Location', `${SITE_BASE}/test/${search}`);
    res.end();
    return;
  }
  if (path === `${SITE_BASE}/test/pdf.js`) {
    try {
      send(res, await pdfBundle(), types['.js']);
    } catch (error) {
      next(error);
    }
    return;
  }
  const asset = testAsset(path);
  if (asset) {
    send(res, asset.body, asset.type);
    return;
  }
  serveV2(path, res, next);
}

function testAsset(path: string): { body: string; type: string } | null {
  const root = `${SITE_BASE}/test`;
  if (path === root || path === `${root}/` || path === `${root}/index.html`) {
    return { body: readFileSync(resolve('test/index.html'), 'utf8'), type: types['.html'] };
  }
  if (path === `${root}/test.css`) {
    return { body: readFileSync(resolve('test/test.css'), 'utf8'), type: types['.css'] };
  }
  if (path === `${root}/app.js`) {
    return { body: testAppSource(), type: types['.js'] };
  }
  if (path === `${root}/layout.js`) {
    return { body: readFileSync(resolve('v2/layout.js'), 'utf8'), type: types['.js'] };
  }
  if (path === `${root}/labels.js`) {
    return { body: readFileSync(resolve('test/labels.mjs'), 'utf8'), type: types['.js'] };
  }
  if (path === `${root}/steps.js`) {
    return { body: readFileSync(resolve('test/steps.mjs'), 'utf8'), type: types['.js'] };
  }
  if (path === `${root}/favicon.svg`) {
    return { body: readFileSync(resolve('v2/favicon.svg'), 'utf8'), type: types['.svg'] };
  }
  if (path === `${root}/OFL.txt`) {
    return { body: readFileSync(resolve('test/fonts/OFL.txt'), 'utf8'), type: types['.txt'] };
  }
  return null;
}

function serveV2(path: string, res: ServerResponse, next: (err?: unknown) => void) {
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
  send(res, readFileSync(resolve('v2', fileName)), types[ext] ?? 'application/octet-stream');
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
