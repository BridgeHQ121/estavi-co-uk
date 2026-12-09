/**
 * Local browser harness: Chromium (playwright-core) loads https://estavi.co.uk/… but every request
 * is answered by the real Worker handler (worker/index.ts) over a fake ASSETS binding that reads
 * dist/. So pages are tested with the production CSP and headers, without a network or a port.
 * Requests to any other host are aborted and recorded (the site must make none), except the
 * Cloudflare beacon, which is answered with an empty script.
 *
 * Notes:
 *  - Navigate to canonical URLs (trailing slash). A redirect answered through route.fulfill is not
 *    intercepted again by Chromium, so redirect behaviour is covered by tests/worker.test.ts.
 *  - In --single-process mode (see launchBrowser) closing a context ends the browser: use one
 *    context per browser and change viewport / colour scheme with page.setViewportSize and
 *    page.emulateMedia instead.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { handle } from '../../worker/index.ts';

export const ORIGIN = 'https://preview.estavi-co-uk.workers.dev';

const CANDIDATES = [
  process.env.CHROME_PATH,
  path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
  path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

/**
 * Launches Chromium. Tries Playwright's own build, then local candidates; if the OS sandbox the
 * tests run in forbids Chromium's multi-process bootstrap (macOS Seatbelt: "bootstrap_check_in …
 * Permission denied"), falls back to --single-process, which needs no Mach service registration.
 * QA_SINGLE_PROCESS=1 skips straight to that mode.
 */
export async function launchBrowser() {
  const attempts = [];
  const existing = CANDIDATES.filter((p) => p && fs.existsSync(p));
  if (process.env.QA_SINGLE_PROCESS !== '1') {
    attempts.push({});
    for (const executablePath of existing) attempts.push({ executablePath });
  }
  for (const executablePath of existing) attempts.push({ executablePath, args: ['--single-process'] });
  const errors = [];
  for (const opts of attempts) {
    try {
      return await chromium.launch({ headless: true, timeout: 30000, ...opts });
    } catch (err) {
      errors.push(`${opts.executablePath ?? 'playwright default'} ${opts.args?.join(' ') ?? ''}: ${String(err.message).split('\n')[0]}`);
    }
  }
  throw new Error(`No usable Chromium. Set CHROME_PATH or run: npx playwright-core install chromium-headless-shell\n${errors.join('\n')}`);
}

/** Fake Cloudflare ASSETS binding: html_handling auto-trailing-slash + not_found_handling 404-page. */
export function fakeAssets(distDir) {
  const read = (rel) => {
    const file = path.join(distDir, rel);
    if (!file.startsWith(distDir)) return null;
    try {
      const st = fs.statSync(file);
      return st.isFile() ? fs.readFileSync(file) : null;
    } catch {
      return null;
    }
  };
  const types = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.xml': 'application/xml',
    '.txt': 'text/plain',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
  };
  const typeOf = (p) => types[path.extname(p).toLowerCase()] ?? 'application/octet-stream';
  return {
    async fetch(request) {
      const url = new URL(request.url);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('\0')) return new Response('Bad Request', { status: 400 });
      const body = (buf, p, status = 200) => new Response(request.method === 'HEAD' ? null : buf, { status, headers: { 'Content-Type': typeOf(p) } });
      if (pathname.endsWith('/')) {
        const file = read(path.join(pathname, 'index.html'));
        if (file) return body(file, 'index.html');
      } else {
        const file = read(pathname);
        if (file) {
          if (pathname.endsWith('/index.html')) return new Response(null, { status: 307, headers: { Location: pathname.slice(0, -'index.html'.length) + url.search } });
          return body(file, pathname);
        }
        if (read(path.join(pathname, 'index.html'))) return new Response(null, { status: 307, headers: { Location: `${pathname}/${url.search}` } });
        if (pathname.endsWith('.html') && read(pathname.replace(/\.html$/, '/index.html'))) {
          return new Response(null, { status: 307, headers: { Location: `${pathname.replace(/\.html$/, '/')}${url.search}` } });
        }
      }
      // Nearest 404.html up the tree.
      let dir = pathname.endsWith('/') ? pathname : path.posix.dirname(pathname);
      for (;;) {
        const nf = read(path.posix.join(dir, '404.html'));
        if (nf) return body(nf, '404.html', 404);
        if (dir === '/' || dir === '.' || dir === '') break;
        dir = path.posix.dirname(dir);
      }
      return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    },
  };
}

/**
 * Creates a browser context whose requests are served by the Worker. Returns the context and a
 * `report` object collecting console errors, CSP violations, failed and external requests.
 */
export async function siteContext(browser, { distDir = path.resolve('dist'), viewport = { width: 1280, height: 800 }, colorScheme = 'light', locale = 'en-GB', javaScriptEnabled = true } = {}) {
  const context = await browser.newContext({ viewport, colorScheme, locale, javaScriptEnabled, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const assets = fakeAssets(path.resolve(distDir));
  const report = { consoleErrors: [], cspViolations: [], external: [], failed: [], harness: [] };
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    try {
      if (url.hostname === 'static.cloudflareinsights.com') {
        await route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* beacon stub */' });
        return;
      }
      if (url.hostname !== 'preview.estavi-co-uk.workers.dev' && url.hostname !== 'estavi.co.uk' && url.hostname !== 'www.estavi.co.uk') {
        if (!url.protocol.startsWith('data') && !url.protocol.startsWith('blob')) report.external.push(url.href);
        await route.abort();
        return;
      }
      const res = await handle(new Request(url.href, { method: req.method() }), { ASSETS: assets });
      const headers = {};
      res.headers.forEach((v, k) => {
        headers[k] = v;
      });
      const buf = Buffer.from(await res.arrayBuffer());
      await route.fulfill({ status: res.status, headers, body: buf });
    } catch (err) {
      report.harness.push(`${url.href}: ${err?.stack ?? err}`);
      await route.fulfill({ status: 500, contentType: 'text/plain', body: 'harness error' }).catch(() => {});
    }
  });
  context.on('page', (page) => attachReporters(page, report));
  return { context, report };
}

export function attachReporters(page, report) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/Content Security Policy|Content-Security-Policy/i.test(text)) report.cspViolations.push(text);
      else report.consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => report.consoleErrors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => {
    const url = req.url();
    if (url.startsWith(ORIGIN)) report.failed.push(`${url} ${req.failure()?.errorText ?? ''}`);
  });
}

/** Horizontal overflow check: the document must never be wider than the viewport. */
export async function overflowOf(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = doc.scrollWidth - doc.clientWidth;
    if (overflow <= 1) return null;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.right > doc.clientWidth + 1 || r.left < -1) {
        offenders.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`);
        if (offenders.length > 6) break;
      }
    }
    return { overflow, offenders };
  });
}
