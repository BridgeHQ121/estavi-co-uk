import type { APIRoute, GetStaticPaths } from 'astro';
import { NON_DEFAULT_LANGS, type Lang } from '../../lib/locales.ts';
import { renderRss } from '../rss.xml.ts';

export const getStaticPaths: GetStaticPaths = () => NON_DEFAULT_LANGS.map((lang) => ({ params: { lang } }));

export const GET: APIRoute = ({ params }) => renderRss(params.lang as Lang);
