import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { LANGS, LOCALES, localePath } from '../lib/locales.ts';
import { t } from '../lib/i18n/index.ts';
import { AUTHOR_NAME, LICENSE_URL, PROFILES, REPO_URL, SITE_NAME, SITE_URL, absoluteUrl } from '../lib/site.ts';
import { GUIDES, LIVE_TOOLS, TOOLS, guidePath, toolPath } from '../lib/tools-registry.ts';
import { textResponse } from '../lib/xml.ts';

export const GET: APIRoute = async () => {
  const en = t('en');
  const lines: string[] = [
    `# ${SITE_NAME}`,
    '',
    `> ${en.meta.siteDescription}`,
    '',
    `- Author: ${AUTHOR_NAME} (London, United Kingdom — https://sinaestavi.com/)`,
    `- Canonical site: ${SITE_URL}/`,
    `- Open-source repository (MIT): ${REPO_URL}`,
    `- Licence: ${LICENSE_URL}`,
    `- Languages (${LANGS.length}): ${LANGS.map((l) => `${LOCALES[l].tag} (${LOCALES[l].native})`).join(', ')}`,
    '',
    '## Live Interactive Instruments (Client-Side, Zero Sign-Up)',
  ];

  for (const tool of LIVE_TOOLS) {
    const reg = en.registry[tool.id];
    lines.push(`- [${reg.name}](${absoluteUrl(toolPath(tool))}): ${reg.summary} (Engine: \`${tool.engine}\`)`);
  }

  lines.push('', '## Engineering Guides (10 Languages)');
  for (const g of GUIDES) {
    const entry = await getEntry('guides', `en/${g.slug}`);
    lines.push(`- [${entry?.data.title ?? g.slug}](${absoluteUrl(guidePath(g.slug))}): ${entry?.data.description ?? ''}`);
  }

  lines.push('', '## Planned Instruments');
  for (const tool of TOOLS.filter((x) => x.status !== 'live')) {
    const reg = en.registry[tool.id];
    lines.push(`- ${reg.name} (${tool.status}): ${reg.summary}`);
  }

  lines.push('', '## Official Companion Sites & Profiles');
  for (const p of PROFILES) {
    lines.push(`- ${p.label}: ${p.url}`);
  }

  lines.push('', '## Language Editions');
  for (const l of LANGS) {
    lines.push(`- ${LOCALES[l].native} (${LOCALES[l].tag}): ${absoluteUrl(localePath(l, '/'))}`);
  }

  lines.push('', `Full text reference: ${SITE_URL}/llms-full.txt`);
  return textResponse(`${lines.join('\n')}\n`);
};
