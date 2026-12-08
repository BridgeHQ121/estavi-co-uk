/**
 * Runs one instrument's end-to-end module against a built dist directory.
 *   node scripts/e2e/run-one.mjs <token-cost|neural-autograd|merkle-verifier|schema-validator> [lang=en] [distDir=dist] [width=1280] [scheme=light]
 * Exit code 0 only when the module passes AND the page logged no console/CSP errors and made no
 * external requests.
 */
import path from 'node:path';
import { ORIGIN, launchBrowser, overflowOf, siteContext } from '../qa/harness.mjs';

const [tool, lang = 'en', distDir = 'dist', width = '1280', scheme = 'light'] = process.argv.slice(2);
const modules = {
  'token-cost': './token-cost.mjs',
  'neural-autograd': './neural-autograd.mjs',
  'merkle-verifier': './merkle-verifier.mjs',
  'schema-validator': './schema-validator.mjs',
};
if (!modules[tool]) {
  console.error(`Unknown tool "${tool}". Use one of: ${Object.keys(modules).join(', ')}`);
  process.exit(2);
}
const { run } = await import(modules[tool]);
const browser = await launchBrowser();
const w = Number(width);
const { context, report } = await siteContext(browser, { distDir: path.resolve(distDir), viewport: { width: w, height: w < 600 ? 812 : 900 }, colorScheme: scheme });
const page = await context.newPage();
let ok = true;
try {
  const checks = await run(page, { lang, origin: ORIGIN });
  console.log(`PASS ${tool} [${lang} ${w}px ${scheme}]: ${checks.length} checks — ${checks.join('; ')}`);
  const overflow = await overflowOf(page);
  if (overflow) {
    ok = false;
    console.log(`FAIL overflow ${JSON.stringify(overflow)}`);
  }
} catch (err) {
  ok = false;
  console.log(`FAIL ${tool} [${lang} ${w}px ${scheme}]: ${err?.stack ?? err}`);
}
for (const key of ['consoleErrors', 'cspViolations', 'external', 'failed', 'harness']) {
  if (report[key].length) {
    ok = false;
    console.log(`FAIL ${key}: ${report[key].join('\n  ')}`);
  }
}
await browser.close();
process.exit(ok ? 0 : 1);
