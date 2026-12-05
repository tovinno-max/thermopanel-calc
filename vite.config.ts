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

/** The trial page is the current calculator without the outside scrap dimensions. */
function testAppSource() {
  const source = readFileSync(resolve('v2/app.js'), 'utf8');
  const marker = '  for (const panel of layout.panels) {\n    const x0 = Math.max(panel.x, 0);';
  const start = source.indexOf(marker);
  const end = source.indexOf('\n}\n\nfunction measureText', start);
  if (start < 0 || end < 0) throw new Error('outside dimension loop not found');
  let app = source.slice(0, start) + source.slice(end + 1);
  const paint = [
    '  for (const label of plan.labels) {',
    '    paintLines(svg, label.cx, -label.cy, label.lines, label.fontPx, mmPerPx, label.fill, label.weight);',
    '  }',
    '',
  ].join('\n');
  const injected = [
    '  for (const dim of plan.dimensions ?? []) drawInsideDimension(svg, dim, mmPerPx);',
    '  for (const label of plan.labels) {',
    '    if (label.halo) {',
    '      svgEl(\'rect\', {',
    '        x: label.box.minX,',
    '        y: -label.box.maxY,',
    '        width: label.box.maxX - label.box.minX,',
    '        height: label.box.maxY - label.box.minY,',
    '        rx: 3 * mmPerPx,',
    '        fill: \'#ffffff\',',
    '        stroke: \'none\',',
    '      }, svg);',
    '    }',
    '    paintLines(svg, label.cx, -label.cy, label.lines, label.fontPx, mmPerPx, label.fill, label.weight);',
    '  }',
    '',
  ].join('\n');
  if (!app.includes(paint)) throw new Error('label paint not found');
  app = app.replace(paint, injected);
  if (app.includes('String(panel.cutLeft)')) throw new Error('scrap dimensions still present');
  return `${app}
function drawInsideDimension(svg, dim, mmPerPx) {
  const color = dim.color || DIM;
  for (const line of dim.lines) {
    svgEl('line', {
      x1: line.x1,
      y1: -line.y1,
      x2: line.x2,
      y2: -line.y2,
      stroke: color,
      'stroke-width': 1.15,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  const len = (dim.arrowPx || 0) * mmPerPx;
  if (!(len > 0)) return;
  for (const tip of dim.arrowTips || []) {
    const cos = Math.cos(tip.angle);
    const sin = Math.sin(tip.angle);
    const bx = tip.x - cos * len;
    const by = -tip.y - sin * len;
    const ox = -sin * len * 0.42;
    const oy = cos * len * 0.42;
    svgEl('polygon', {
      points: \`\${tip.x},\${-tip.y} \${bx + ox},\${by + oy} \${bx - ox},\${by - oy}\`,
      fill: color,
    }, svg);
  }
}
`;
}

function send(res: ServerResponse, body: string | Uint8Array, type: string) {
  res.setHeader('Content-Type', type);
  res.end(body);
}

/**
 * Vite builds the v1 archive into dist/v1. The calculator from v2/ is copied to
 * dist/ with relative asset paths. /v2/ redirects to that root.
 * /test/ is a separate copy with inside-wall dimensions.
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
  if (path === `${SITE_BASE}/test/pdf.js`) {
    try {
      send(res, await pdfBundle(), types['.js']);
    } catch (error) {
      next(error);
    }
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
