import type { APIRoute } from 'astro';
import { SITE_URL } from '../lib/site.ts';
import { textResponse } from '../lib/xml.ts';

export const GET: APIRoute = () =>
  textResponse(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
