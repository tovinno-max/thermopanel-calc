import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { profAppSource, profIndexSource, profOpeningsSource, profStyleSource } from './prof/patch.mjs';
import { profGestureSource, profPageAppSource, profPageIndexSource, profPageOpeningsSource, profPageStyleSource, profRemovedSource } from './prof/page.mjs';
import { colorAppSource, colorGestureSource, colorIndexSource, colorMasonrySource, colorOpeningsSource, colorPaletteSource, colorRemovedSource, colorStyleSource } from './color/patch.mjs';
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

/** Old /v2/ address. Relative, so a copied dist/ still resolves. */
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

function testLabelsSource() {
  return readFileSync(resolve('test/labels.mjs'), 'utf8').replaceAll(
    "from '../v2/layout.js'",
    "from './layout.js'",
  );
}

function testIndexSource() {
  return readFileSync(resolve('v2/index.html'), 'utf8').replace('href="./v1/"', 'href="../v1/"');
}

/** The trial page is the root app. A later experiment can patch this copy only. */
function testAppSource() {
  return readFileSync(resolve('v2/app.js'), 'utf8');
}

function send(res: ServerResponse, body: string | Uint8Array, type: string) {
  res.setHeader('Content-Type', type);
  res.end(body);
}

/**
 * Vite builds the v1 archive into dist/v1. The calculator from v2/ is copied to
 * dist/ with relative asset paths. /v2/ redirects to that root.
 * /test/ is the same calculator, so the next trial can be published there first.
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
      const v2Dir = resolve(dist, 'v2');
      mkdirSync(v2Dir, { recursive: true });
      writeFileSync(resolve(v2Dir, 'index.html'), redirectHtml());
      const testDir = resolve(dist, 'test');
      mkdirSync(testDir, { recursive: true });
      writeFileSync(resolve(testDir, 'index.html'), testIndexSource());
      writeFileSync(resolve(testDir, 'app.js'), testAppSource());
      writeFileSync(resolve(testDir, 'labels.js'), testLabelsSource());
      for (const file of ['styles.css', 'layout.js', 'steps.js', 'favicon.svg']) {
        cpSync(resolve('v2', file), resolve(testDir, file));
      }
      cpSync(resolve('v2/fonts/OFL.txt'), resolve(testDir, 'OFL.txt'));
      writeFileSync(resolve(testDir, 'pdf.js'), await pdfBundle());
      const profDir = resolve(dist, 'prof');
      mkdirSync(profDir, { recursive: true });
      writeFileSync(resolve(profDir, 'index.html'), profPageIndexSource());
      writeFileSync(resolve(profDir, 'app.js'), profPageAppSource());
      writeFileSync(resolve(profDir, 'openings.js'), profPageOpeningsSource());
      writeFileSync(resolve(profDir, 'removed.js'), profRemovedSource());
      writeFileSync(resolve(profDir, 'gesture.js'), profGestureSource());
      writeFileSync(resolve(profDir, 'styles.css'), profPageStyleSource());
      writeFileSync(resolve(profDir, 'labels.js'), testLabelsSource());
      for (const file of ['layout.js', 'steps.js', 'favicon.svg']) {
        cpSync(resolve('v2', file), resolve(profDir, file));
      }
      cpSync(resolve('v2/fonts/OFL.txt'), resolve(profDir, 'OFL.txt'));
      writeFileSync(resolve(profDir, 'pdf.js'), await pdfBundle());
      const colorDir = resolve(dist, 'color');
      mkdirSync(colorDir, { recursive: true });
      writeFileSync(resolve(colorDir, 'index.html'), colorIndexSource());
      writeFileSync(resolve(colorDir, 'app.js'), colorAppSource());
      writeFileSync(resolve(colorDir, 'styles.css'), colorStyleSource());
      writeFileSync(resolve(colorDir, 'palette.js'), colorPaletteSource());
      writeFileSync(resolve(colorDir, 'masonry.js'), colorMasonrySource());
      writeFileSync(resolve(colorDir, 'removed.js'), colorRemovedSource());
      writeFileSync(resolve(colorDir, 'gesture.js'), colorGestureSource());
      writeFileSync(resolve(colorDir, 'openings.js'), colorOpeningsSource());
      writeFileSync(resolve(colorDir, 'labels.js'), testLabelsSource());
      for (const file of ['layout.js', 'steps.js', 'favicon.svg']) {
        cpSync(resolve('v2', file), resolve(colorDir, file));
      }
      cpSync(resolve('v2/fonts/OFL.txt'), resolve(colorDir, 'OFL.txt'));
      writeFileSync(resolve(colorDir, 'pdf.js'), await pdfBundle());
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
  if (path === `${SITE_BASE}/color/pdf.js` || path === `${SITE_BASE}/prof/pdf.js` || path === `${SITE_BASE}/test/pdf.js`) {
    try {
      send(res, await pdfBundle(), types['.js']);
    } catch (error) {
      next(error);
    }
    return;
  }
  const colored = colorAsset(path);
  if (colored) {
    send(res, colored.body, colored.type);
    return;
  }
  const prof = profAsset(path);
  if (prof) {
    send(res, prof.body, prof.type);
    return;
  }
  const trial = testAsset(path);
  if (trial) {
    send(res, trial.body, trial.type);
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
  return ['/v2', '/v2/', '/v2/index.html'].some((suffix) => path === `${SITE_BASE}${suffix}`);
}

function colorAsset(path: string): { body: string; type: string } | null {
  if (path === `${SITE_BASE}/color` || path === `${SITE_BASE}/color/` || path === `${SITE_BASE}/color/index.html`) {
    return { body: colorIndexSource(), type: types['.html'] };
  }
  const prefix = `${SITE_BASE}/color/`;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  if (name === 'app.js') return { body: colorAppSource(), type: types['.js'] };
  if (name === 'styles.css') return { body: colorStyleSource(), type: types['.css'] };
  if (name === 'palette.js') return { body: colorPaletteSource(), type: types['.js'] };
  if (name === 'masonry.js') return { body: colorMasonrySource(), type: types['.js'] };
  if (name === 'removed.js') return { body: colorRemovedSource(), type: types['.js'] };
  if (name === 'gesture.js') return { body: colorGestureSource(), type: types['.js'] };
  if (name === 'openings.js') return { body: colorOpeningsSource(), type: types['.js'] };
  if (name === 'labels.js') return { body: testLabelsSource(), type: types['.js'] };
  if (name === 'OFL.txt') return { body: readFileSync(resolve('v2/fonts/OFL.txt'), 'utf8'), type: types['.txt'] };
  if (['layout.js', 'steps.js', 'favicon.svg'].includes(name)) {
    const ext = name.slice(name.lastIndexOf('.'));
    return { body: readFileSync(resolve('v2', name), 'utf8'), type: types[ext] ?? 'application/octet-stream' };
  }
  return null;
}

function profAsset(path: string): { body: string; type: string } | null {
  if (path === `${SITE_BASE}/prof` || path === `${SITE_BASE}/prof/` || path === `${SITE_BASE}/prof/index.html`) {
    return { body: profPageIndexSource(), type: types['.html'] };
  }
  const prefix = `${SITE_BASE}/prof/`;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  if (name === 'app.js') return { body: profPageAppSource(), type: types['.js'] };
  if (name === 'openings.js') return { body: profPageOpeningsSource(), type: types['.js'] };
  if (name === 'removed.js') return { body: profRemovedSource(), type: types['.js'] };
  if (name === 'gesture.js') return { body: profGestureSource(), type: types['.js'] };
  if (name === 'styles.css') return { body: profPageStyleSource(), type: types['.css'] };
  if (name === 'labels.js') return { body: testLabelsSource(), type: types['.js'] };
  if (name === 'OFL.txt') return { body: readFileSync(resolve('v2/fonts/OFL.txt'), 'utf8'), type: types['.txt'] };
  if (['layout.js', 'steps.js', 'favicon.svg'].includes(name)) {
    const ext = name.slice(name.lastIndexOf('.'));
    return { body: readFileSync(resolve('v2', name), 'utf8'), type: types[ext] ?? 'application/octet-stream' };
  }
  return null;
}

function testAsset(path: string): { body: string; type: string } | null {
  if (path === `${SITE_BASE}/test` || path === `${SITE_BASE}/test/` || path === `${SITE_BASE}/test/index.html`) {
    return { body: testIndexSource(), type: types['.html'] };
  }
  const prefix = `${SITE_BASE}/test/`;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  if (name === 'app.js') return { body: testAppSource(), type: types['.js'] };
  if (name === 'labels.js') return { body: testLabelsSource(), type: types['.js'] };
  if (name === 'OFL.txt') return { body: readFileSync(resolve('v2/fonts/OFL.txt'), 'utf8'), type: types['.txt'] };
  if (['styles.css', 'layout.js', 'steps.js', 'favicon.svg'].includes(name)) {
    const ext = name.slice(name.lastIndexOf('.'));
    return { body: readFileSync(resolve('v2', name), 'utf8'), type: types[ext] ?? 'application/octet-stream' };
  }
  return null;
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
