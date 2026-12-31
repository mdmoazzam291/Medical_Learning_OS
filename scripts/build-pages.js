import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notFoundPage } from './not-found-page.js';
import { publicFiles } from './public-surface.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultOutput = join(repoRoot, 'dist-pages');

// ADR-212: every file here is public static code (learner data comes only from the API, which keeps its own
// no-store). "no-cache" lets browsers keep a copy but check it on every load (a tiny 304 when unchanged), so a
// deploy is still seen at once, and it keeps pages eligible for the instant back/forward cache. Fonts and icons
// change rarely and get a long cache.
const securityHeaders = `/*
  Cache-Control: no-cache
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; script-src 'self' https://js.sentry-cdn.com https://browser.sentry-cdn.com https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' blob: https://iyapppmeieqhflnzslao.supabase.co; connect-src 'self' https://iyapppmeieqhflnzslao.supabase.co https://api.medretica.com https://o4512152153751552.ingest.us.sentry.io https://cloudflareinsights.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
/web/fonts/*
  ! Cache-Control
  Cache-Control: public, max-age=2592000, stale-while-revalidate=31536000
/web/*.png
  ! Cache-Control
  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000
/web/*.svg
  ! Cache-Control
  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000
`;

const productionOrigin = 'https://iyapppmeieqhflnzslao.supabase.co';
const stagingOrigin = 'https://vwtdwafjrraptrgeshzt.supabase.co';

// ADR-251: /reviewer is the short address sent to Founding Reviewers.
const redirects = `/oauth/consent /web/oauth-consent.html 200\n/reviewer /web/reviewer 301\n`;

// ADR-212: pages load their code as ES modules that import more modules (31 files, 4 levels deep on Study).
// Listing the whole static import graph as <link rel="modulepreload"> lets the browser fetch every file in one
// round instead of discovering them level by level.
const IMPORT_RE = /(?:^|[;\n])\s*(?:import|export)\s+(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g;
export async function moduleGraph(outputDirectory, entries) {
  const seen = new Set();
  const visit = async (urlPath) => {
    if (seen.has(urlPath)) return;
    seen.add(urlPath);
    let source;
    try { source = await readFile(resolve(outputDirectory, '.' + urlPath), 'utf8'); } catch { return; }
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1];
      if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
      const next = new URL(spec, 'https://x' + urlPath).pathname;
      if (next.endsWith('.js')) await visit(next);
    }
  };
  for (const entry of entries) await visit(entry);
  return [...seen];
}

async function addModulePreloads(outputDirectory, htmlPath) {
  const file = resolve(outputDirectory, htmlPath);
  const html = await readFile(file, 'utf8');
  if (html.includes('rel="modulepreload"') || !html.includes('</head>')) return 0;
  const entries = [...html.matchAll(/<script type="module" src="(\/[^"?#]+\.js)"><\/script>/g)].map((m) => m[1]);
  if (!entries.length) return 0;
  const graph = await moduleGraph(outputDirectory, entries);
  const links = graph.map((path) => '<link rel="modulepreload" href="' + path + '">').join('');
  await writeFile(file, html.replace('</head>', links + '</head>'), 'utf8');
  return graph.length;
}

async function copyPublicFile(relativePath, outputDirectory) {
  const source = resolve(repoRoot, relativePath);
  const destination = resolve(outputDirectory, relativePath);
  const sourceInfo = await stat(source);
  if (!sourceInfo.isFile()) throw new Error(`Public surface entry is not a file: ${relativePath}`);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(source, destination);
}

export async function buildPages({
  outputDirectory = process.env.MLOS_PAGES_OUTPUT || defaultOutput,
  staging = false,
  stagingPublishableKey,
} = {}) {
  if (staging ? !/^sb_publishable_[A-Za-z0-9_-]+$/.test(stagingPublishableKey ?? '') : stagingPublishableKey !== undefined) {
    throw new Error('A publishable staging key is required only for an explicit staging build');
  }
  const output = resolve(outputDirectory);
  if (staging && output === defaultOutput) throw new Error('Choose a separate staging output directory');
  if (output === repoRoot || repoRoot.startsWith(`${output}/`)) {
    throw new Error('Refusing unsafe Pages output path');
  }

  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });

  for (const relativePath of publicFiles) {
    await copyPublicFile(relativePath, output);
  }

  // Preserve the existing root learner route without widening the public surface.
  await copyFile(resolve(repoRoot, 'web/index.html'), resolve(output, 'index.html'));
  if (staging) {
    const config = { projectUrl: stagingOrigin, publishableKey: stagingPublishableKey };
    await writeFile(resolve(output, 'web/cloud-config.js'), 'export const cloudConfig = ' + JSON.stringify(config, null, 2) + ';\n', 'utf8');
  }
  const htmlFiles = ['index.html', ...(await readdir(resolve(output, 'web'))).filter((f) => f.endsWith('.html')).map((f) => 'web/' + f)];
  for (const htmlPath of htmlFiles) await addModulePreloads(output, htmlPath);
  const headers = staging ? securityHeaders.replaceAll(productionOrigin, stagingOrigin) : securityHeaders;
  await writeFile(resolve(output, '404.html'), notFoundPage, 'utf8');
  await writeFile(resolve(output, '_headers'), headers, 'utf8');
  await writeFile(resolve(output, '_redirects'), redirects, 'utf8');

  return { outputDirectory: output, fileCount: publicFiles.length + 4 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--staging')) {
    throw new Error('Usage: node scripts/build-pages.js [--staging]');
  }
  const result = await buildPages({
    staging: args[0] === '--staging',
    stagingPublishableKey: process.env.MLOS_STAGING_PUBLISHABLE_KEY,
  });
  console.log(`Cloudflare Pages bundle ready: ${result.outputDirectory} (${result.fileCount} files)`);
}
