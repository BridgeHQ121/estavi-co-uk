import type { APIRoute } from 'astro';
import { DEFAULT_LANG, LANGS, LOCALES, localePath } from '../lib/locales.ts';
import { LAUNCH_DATE, absoluteUrl } from '../lib/site.ts';
import { GUIDES, LIVE_TOOLS, guidePath, toolPath } from '../lib/tools-registry.ts';
import { escapeXml, xmlResponse } from '../lib/xml.ts';

export const GET: APIRoute = () => {
  const routes: Array<{ path: string; lastmod: string; priority: string }> = [
    { path: '/', lastmod: LAUNCH_DATE, priority: '1.0' },
    ...LIVE_TOOLS.map((t) => ({ path: toolPath(t), lastmod: t.since ?? LAUNCH_DATE, priority: '0.9' })),
    { path: '/guides/', lastmod: LAUNCH_DATE, priority: '0.8' },
    ...GUIDES.map((g) => ({ path: guidePath(g.slug), lastmod: g.updated, priority: '0.8' })),
    { path: '/roadmap/', lastmod: LAUNCH_DATE, priority: '0.7' },
  ];

  const entries: string[] = [];
  for (const r of routes) {
    const alternates = [
      ...LANGS.map(
        (l) =>
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(LOCALES[l].tag)}" href="${escapeXml(absoluteUrl(localePath(l, r.path)))}" />`,
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(absoluteUrl(localePath(DEFAULT_LANG, r.path)))}" />`,
    ].join('\n');

    for (const l of LANGS) {
      entries.push(
        `  <url>\n    <loc>${escapeXml(absoluteUrl(localePath(l, r.path)))}</loc>\n    <lastmod>${escapeXml(r.lastmod)}</lastmod>\n    <priority>${r.priority}</priority>\n${alternates}\n  </url>`,
      );
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
  return xmlResponse(xml);
};
