import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const projectRoot = process.cwd();
const outHtmlPath =
  process.argv[2] ||
  path.join(projectRoot, 'dist-standalone', 'celestia_wings_playable.html');

// 1. Locate compiled Tailwind + globals.css from `next build`
const chunksDir = path.join(projectRoot, '.next', 'static', 'chunks');
const cssFiles = fs
  .readdirSync(chunksDir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => fs.readFileSync(path.join(chunksDir, f), 'utf8'));

if (cssFiles.length === 0) {
  throw new Error('No compiled CSS found in .next/static/chunks — run `npm run build` first.');
}
const compiledCss = cssFiles.join('\n');

// 2. Create temporary standalone React entry + Rolldown config
const tmpDir = path.join(projectRoot, '.standalone-tmp');
fs.mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'entry.tsx');
fs.writeFileSync(
  entryPath,
  `import React from 'react';
import { createRoot } from 'react-dom/client';
import CelestiaGame from '../src/components/CelestiaGame';

const rootEl = document.getElementById('celestia-root');
if (rootEl) {
  createRoot(rootEl).render(<CelestiaGame />);
}
`,
  'utf8',
);

const configPath = path.join(tmpDir, 'rolldown.config.mjs');
const bundleOutPath = path.join(tmpDir, 'bundle.js');
fs.writeFileSync(
  configPath,
  `import path from 'node:path';
export default {
  input: ${JSON.stringify(entryPath)},
  resolve: {
    alias: {
      '@': ${JSON.stringify(path.join(projectRoot, 'src'))},
    },
  },
  transform: {
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.NEXT_PUBLIC_DEFAULT_GRAPHICS': '"high"',
    },
  },
  output: {
    file: ${JSON.stringify(bundleOutPath)},
    format: 'iife',
    minify: true,
    codeSplitting: false,
  },
};
`,
  'utf8',
);

// 3. Run Rolldown to bundle React 19 + Three.js + Pro-Grade 3D Engine into single IIFE
const rolldownBin = path.join(projectRoot, 'node_modules', '.bin', 'rolldown');
execFileSync(rolldownBin, ['-c', configPath], { stdio: 'inherit', cwd: projectRoot });

let bundleJs = fs.readFileSync(bundleOutPath, 'utf8');

// 4. Replace relative fallback image URL with a lightweight sky gradient SVG data URI (keeps HTML ~750KB & 100% offline!)
const fallbackSvg =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%231d56c4'/%3E%3Cstop offset='55%25' stop-color='%237cc4fa'/%3E%3Cstop offset='100%25' stop-color='%23fff2cf'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1600' height='900' fill='url(%23g)'/%3E%3C/svg%3E";
bundleJs = bundleJs.replaceAll('/images/celestia-key-art.jpg', fallbackSvg);

// Safely escape closing script tags inside JS strings
const safeJs = bundleJs.replace(/<\/script/gi, '<\\/script');
const safeCss = compiledCss.replace(/<\/style/gi, '<\\/style');

// 5. Assemble 100% self-contained single-file HTML (zero external CDN requests!)
const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
  <title>CELESTIA WINGS — 天界オープンワールド・アクションRPG（完全3D試遊版）</title>
  <style>
${safeCss}
  </style>
</head>
<body class="antialiased bg-[#7fb8f5] text-slate-900 overflow-hidden">
  <div id="celestia-root"></div>
  <script>
window.process = window.process || { env: { NODE_ENV: 'production', NEXT_PUBLIC_DEFAULT_GRAPHICS: 'high' } };
${safeJs}
  </script>
</body>
</html>
`;

fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
fs.writeFileSync(outHtmlPath, html, 'utf8');
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(
  `Built standalone Three.js 3D HTML: ${outHtmlPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`,
);
