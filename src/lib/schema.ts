/**
 * JSON-LD builders. Every page emits one @graph: WebSite + the page entity (+ BreadcrumbList), all
 * pointing at the single Person entity owned by sinaestavi.com (`PERSON_ID`). The Person node here
 * is deliberately minimal (name, url, sameAs) so this site never contradicts the canonical profile.
 */
import { LOCALES, type Lang } from './locales.ts';
import { AUTHOR_NAME, LICENSE_URL, PERSON_ID, REPO_URL, SAME_AS, SITE_NAME, SITE_URL, absoluteUrl } from './site.ts';

type Node = Record<string, unknown>;

export const WEBSITE_ID = `${SITE_URL}/#website`;

export function personNode(): Node {
  return { '@type': 'Person', '@id': PERSON_ID, name: AUTHOR_NAME, url: 'https://sinaestavi.com/', sameAs: SAME_AS };
}

export function websiteNode(lang: Lang, description: string): Node {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: `${SITE_URL}/`,
    name: SITE_NAME,
    description,
    inLanguage: LOCALES[lang].tag,
    publisher: { '@id': PERSON_ID },
    author: { '@id': PERSON_ID },
    license: LICENSE_URL,
  };
}

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbNode(crumbs: readonly Crumb[]): Node {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: absoluteUrl(c.path) })),
  };
}

export function webPageNode(lang: Lang, path: string, name: string, description: string): Node {
  const url = absoluteUrl(path);
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: LOCALES[lang].tag,
    isPartOf: { '@id': WEBSITE_ID },
    author: { '@id': PERSON_ID },
  };
}

export interface ToolSchemaInput {
  lang: Lang;
  path: string;
  name: string;
  description: string;
  image: string;
  since: string;
  keywords: readonly string[];
}

export function webApplicationNode(t: ToolSchemaInput): Node {
  const url = absoluteUrl(t.path);
  return {
    '@type': 'WebApplication',
    '@id': `${url}#app`,
    name: t.name,
    url,
    description: t.description,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any (modern web browser)',
    browserRequirements: 'Requires JavaScript and the Web Crypto API.',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
    inLanguage: LOCALES[t.lang].tag,
    image: absoluteUrl(t.image),
    datePublished: t.since,
    keywords: t.keywords.join(', '),
    license: LICENSE_URL,
    codeRepository: REPO_URL,
    author: { '@id': PERSON_ID },
    isPartOf: { '@id': WEBSITE_ID },
  };
}

export interface ArticleSchemaInput {
  lang: Lang;
  path: string;
  headline: string;
  description: string;
  image: string;
  published: string;
  updated: string;
  wordCount: number;
  about?: string;
}

export function articleNode(a: ArticleSchemaInput): Node {
  const url = absoluteUrl(a.path);
  return {
    '@type': 'TechArticle',
    '@id': `${url}#article`,
    headline: a.headline,
    description: a.description,
    url,
    mainEntityOfPage: url,
    image: absoluteUrl(a.image),
    inLanguage: LOCALES[a.lang].tag,
    datePublished: a.published,
    dateModified: a.updated,
    wordCount: a.wordCount,
    author: { '@id': PERSON_ID },
    publisher: { '@id': PERSON_ID },
    isPartOf: { '@id': WEBSITE_ID },
    license: LICENSE_URL,
    ...(a.about ? { about: { '@id': a.about } } : {}),
  };
}

export function graph(...nodes: Node[]): Node {
  return { '@context': 'https://schema.org', '@graph': [...nodes, personNode()] };
}
