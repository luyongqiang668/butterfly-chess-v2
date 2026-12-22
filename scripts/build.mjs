#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_MINI = path.join(ROOT, 'dist', 'minigame');
const DIST_WEB = path.join(ROOT, 'dist', 'web');
const DIST_STANDALONE = path.join(ROOT, 'dist', 'standalone');
const PIECES_SRC = path.join(ROOT, 'assets', 'pieces');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyPieces(destDir, ext = '.png') {
  ensureDir(destDir);
  const files = fs.readdirSync(PIECES_SRC).filter((f) => f.endsWith(ext));
  for (const f of files) {
    fs.copyFileSync(path.join(PIECES_SRC, f), path.join(destDir, f));
  }
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

async function buildMiniGame() {
  ensureDir(DIST_MINI);
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main.wx.ts')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2019'],
    outfile: path.join(DIST_MINI, 'game.js'),
  });

  // Copy WeChat Mini Game config templates + remote strategy JSONs
  const tplDir = path.join(ROOT, 'miniprogram-template');
  for (const f of fs.readdirSync(tplDir)) {
    if (f === 'share_cover.png') continue;
    fs.copyFileSync(path.join(tplDir, f), path.join(DIST_MINI, f));
  }
  fs.copyFileSync(path.join(ROOT, 'src', 'config', 'app_config.json'), path.join(DIST_MINI, 'app_config.json'));
  fs.copyFileSync(path.join(ROOT, 'src', 'config', 'game_systems_v1.json'), path.join(DIST_MINI, 'game_systems_v1.json'));

  // Copy crisp PNG piece sprites + 5:4 share cover (universal iOS/Android WeChat compatibility)
  copyPieces(path.join(DIST_MINI, 'assets', 'pieces'), '.png');
  const shareCoverSrc = path.join(tplDir, 'share_cover.png');
  if (fs.existsSync(shareCoverSrc)) {
    fs.copyFileSync(shareCoverSrc, path.join(DIST_MINI, 'assets', 'share_cover.png'));
  }

  const sizeKb = (dirSizeBytes(DIST_MINI) / 1024).toFixed(1);
  console.log(`[minigame] Built dist/minigame/ -> Total package size: ${sizeKb} KB (Limit: 4096 KB)`);
}

async function buildWeb() {
  ensureDir(DIST_WEB);
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main.web.ts')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    outfile: path.join(DIST_WEB, 'bundle.js'),
  });

  fs.copyFileSync(path.join(ROOT, 'web', 'index.html'), path.join(DIST_WEB, 'index.html'));
  copyPieces(path.join(DIST_WEB, 'assets', 'pieces'), '.png');

  // Sync GitHub Pages /docs directory automatically
  const DOCS_DIR = path.join(ROOT, 'docs');
  ensureDir(DOCS_DIR);
  fs.copyFileSync(path.join(DIST_WEB, 'bundle.js'), path.join(DOCS_DIR, 'bundle.js'));
  fs.copyFileSync(path.join(DIST_WEB, 'index.html'), path.join(DOCS_DIR, 'index.html'));
  copyPieces(path.join(DOCS_DIR, 'assets', 'pieces'), '.png');
  fs.writeFileSync(path.join(DOCS_DIR, '.nojekyll'), '', 'utf8');

  // Build self-contained single-file HTML preview (with inline WebP data URIs + inline JS)
  ensureDir(DIST_STANDALONE);
  const inlineMap = {};
  const webpFiles = fs.readdirSync(PIECES_SRC).filter((f) => f.endsWith('.webp'));
  for (const f of webpFiles) {
    const key = f.replace(/\.webp$/, '');
    const b64 = fs.readFileSync(path.join(PIECES_SRC, f)).toString('base64');
    inlineMap[key] = `data:image/webp;base64,${b64}`;
  }

  const htmlTpl = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  const bundleJs = fs.readFileSync(path.join(DIST_WEB, 'bundle.js'), 'utf8');
  const inlineScript = `<script>window.__INLINE_PIECE_ASSETS__=${JSON.stringify(inlineMap)};</script>`;

  const standaloneHtml = htmlTpl
    .replace('<!-- INLINE_ASSETS_PLACEHOLDER -->', inlineScript)
    .replace('<script src="bundle.js"></script>', `<script>${bundleJs}</script>`);

  const outStandalone = path.join(DIST_STANDALONE, 'butterfly_chess_v2_playable.html');
  fs.writeFileSync(outStandalone, standaloneHtml, 'utf8');

  const webKb = (dirSizeBytes(DIST_WEB) / 1024).toFixed(1);
  const standKb = (fs.statSync(outStandalone).size / 1024).toFixed(1);
  console.log(`[web] Built dist/web/ & docs/ (${webKb} KB) & standalone preview (${standKb} KB)`);
}

async function buildServer() {
  const DIST_SERVER = path.join(ROOT, 'dist', 'server');
  ensureDir(DIST_SERVER);
  const outFile = path.join(DIST_SERVER, 'index.mjs');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'server', 'index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: ['node22'],
    external: ['node:*'],
    outfile: outFile,
  });
  const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`[server] Built dist/server/index.mjs (${kb} KB, Node 22 built-in SQLite)`);
}

const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith('--target='))?.split('=')[1] ?? 'all';

if (targetArg === 'minigame') {
  await buildMiniGame();
} else if (targetArg === 'web') {
  await buildWeb();
} else if (targetArg === 'server') {
  await buildServer();
} else {
  await buildMiniGame();
  await buildWeb();
  await buildServer();
}
