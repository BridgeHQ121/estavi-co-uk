import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { DEFAULT_LANG, LOCALES, localePath, type Lang } from '../lib/locales.ts';
import { t } from '../lib/i18n/index.ts';
import { SITE_URL, absoluteUrl } from '../lib/site.ts';
import { GUIDES, guidePath } from '../lib/tools-registry.ts';
import { escapeXml, xmlResponse } from '../lib/xml.ts';

export async function renderRss(lang: Lang): Promise<Response> {
  const d = t(lang);
  const meta = LOCALES[lang];
  const selfUrl = absoluteUrl(localePath(lang, '/rss.xml'));
  const homeUrl = absoluteUrl(localePath(lang, '/'));

  const items = await Promise.all(
    GUIDES.map(async (g) => {
      const entry = await getEntry('guides', `${lang}/${g.slug}`);
      if (!entry) throw new Error(`Missing guide for RSS: ${lang}/${g.slug}`);
      const link = absoluteUrl(localePath(lang, guidePath(g.slug)));
      const pubDate = new Date(`${g.published}T12:00:00Z`).toUTCString();
      return `    <item>\n      <title>${escapeXml(entry.data.title)}</title>\n      <link>${escapeXml(link)}</link>\n      <guid isPermaLink="true">${escapeXml(link)}</guid>\n      <pubDate>${escapeXml(pubDate)}</pubDate>\n      <description>${escapeXml(entry.data.description)}</description>\n    </item>`;
    }),
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>${escapeXml(d.meta.rssTitle)}</title>\n    <link>${escapeXml(homeUrl)}</link>\n    <description>${escapeXml(d.meta.rssDescription)}</description>\n    <language>${escapeXml(meta.tag)}</language>\n    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />\n    <docs>${SITE_URL}/guides/</docs>\n${items.join('\n')}\n  </channel>\n</rss>\n`;
  return xmlResponse(xml, 'application/rss+xml');
}

export const GET: APIRoute = () => renderRss(DEFAULT_LANG);
