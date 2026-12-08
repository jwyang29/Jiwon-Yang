#!/usr/bin/env node
/*
 * Builds one print document out of the project pages, then prints it to
 * PDF with headless Chrome.
 *
 *   npm run pdf
 *
 * Output: portfolio-web.pdf in the repo root. Not inside public/, so it
 * is never deployed with the site.
 *
 * PAGES below is the order of the PDF. It follows the Works archive in
 * about.html. Pages hidden on the live site (Nothing To Hide, Ripple,
 * bloo, IML) are left out; add them back here once they have photographs.
 *
 * The landing page is a WebGL scene you scroll through, so it cannot be
 * printed. Put a still of it in as a cover with COVER below.
 */

import { readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PROJ = join(ROOT, 'public', 'projects');

const PAGES = [
  'about.html',
  'playground.html',
  'chorus.html',
  'sendlove.html',
  'cocoon.html',
  'foldit.html',
  'tidepool.html',
  'silhouette.html',
  'bubblelink.html',
  'aistation.html',
  'gameboy.html',
  'wip.html',
];

// A still of the landing page, relative to public/projects/. Null for none.
const COVER = null;

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TMP_HTML = join(PROJ, '_print.html');
const OUT_PDF = join(ROOT, 'portfolio-web.pdf');

if (!existsSync(CHROME)) {
  console.error(`Chrome not found at ${CHROME}`);
  process.exit(1);
}

const all = (src, re) => [...src.matchAll(re)].map((m) => m[1]);

/*
 * A picture frame whose file is not on disk renders as an empty peach box
 * with the caption in it. That reads as unfinished on paper, so the whole
 * frame comes out. The shape below is the one every image slot uses; the
 * WIP cards hold text rather than an <img> and are left alone.
 */
const FRAME =
  /<div class="window">\s*<div class="window-bar">[\s\S]*?<\/div>\s*<div class="window-body">\s*<img[^>]*?src="([^"]+)"[^>]*>\s*<\/div>\s*<\/div>/g;

function dropEmptyFrames(html, file) {
  return html.replace(FRAME, (frame, src) => {
    if (existsSync(resolve(PROJ, src))) return frame;
    console.log(`  dropped empty frame in ${file}: ${src}`);
    return '';
  });
}

const styles = [];
const bodies = [];

for (const file of PAGES) {
  const path = join(PROJ, file);
  if (!existsSync(path)) {
    console.error(`missing page: ${file}`);
    process.exit(1);
  }
  const src = readFileSync(path, 'utf8');

  const main = src.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (!main) {
    console.error(`no <main> in ${file}`);
    process.exit(1);
  }

  // a page may carry its own <style> block. wip.html does
  for (const s of all(src, /<style[^>]*>([\s\S]*?)<\/style>/gi)) styles.push(s);

  // scripts are deliberately dropped. the only inline one drives the WIP
  // carousel, which the print stylesheet unstacks instead
  bodies.push(
    `<section class="pdf-page" data-src="${file}">\n${dropEmptyFrames(main[1], file)}\n</section>`,
  );
}

const cover = COVER
  ? `<section class="pdf-page pdf-cover"><img src="${COVER}" alt=""></section>`
  : '';

const doc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Jiwon Yang</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jacquarda+Bastarda+9&display=swap">
<link rel="stylesheet" href="./layout.css">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>${styles.join('\n')}</style>
<style>
  /* the combined document is one long page, so the usual main padding
     would stack on every sheet */
  main { max-width: 940px; margin: 0 auto; padding: 0 28px; }
  .pdf-cover { text-align: center; }
  .pdf-cover img { width: 100%; height: auto; }
</style>
</head>
<body>
<main>
${cover}
${bodies.join('\n')}
</main>
</body>
</html>
`;

writeFileSync(TMP_HTML, doc);

try {
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-pdf-header-footer',
      '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=25000',
      `--print-to-pdf=${OUT_PDF}`,
      `file://${TMP_HTML}`,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
} catch (err) {
  console.error(String(err.stderr || err));
  process.exit(1);
} finally {
  rmSync(TMP_HTML, { force: true });
}

const kb = Math.round(statSync(OUT_PDF).size / 1024);
console.log(`${PAGES.length} pages in, ${kb} KB out: ${OUT_PDF}`);
