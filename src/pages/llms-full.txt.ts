import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { t } from '../lib/i18n/index.ts';
import { AUTHOR_NAME, LICENSE_URL, REPO_URL, SITE_NAME, SITE_URL, absoluteUrl } from '../lib/site.ts';
import { GUIDES, LIVE_TOOLS, guidePath, toolPath } from '../lib/tools-registry.ts';
import { textResponse } from '../lib/xml.ts';

export const GET: APIRoute = async () => {
  const en = t('en');
  const sections: string[] = [
    `# ${SITE_NAME} — Full Reference`,
    '',
    `Author: ${AUTHOR_NAME} (https://sinaestavi.com/)`,
    `Site: ${SITE_URL}/`,
    `Repository: ${REPO_URL} (MIT: ${LICENSE_URL})`,
    '',
    '## Instruments & Methodology',
  ];

  const copyByTool = {
    'token-cost': en.tokenCost,
    'neural-autograd': en.autograd,
    'merkle-verifier': en.merkle,
    'schema-validator': en.schemaValidator,
  } as const;

  for (const tool of LIVE_TOOLS) {
    const reg = en.registry[tool.id];
    const copy = copyByTool[tool.id as keyof typeof copyByTool];
    if (!copy) throw new Error(`Missing llms-full copy for live tool: ${tool.id}`);
    sections.push(
      '',
      `### FIG. ${tool.fig} — ${reg.name}`,
      `URL: ${absoluteUrl(toolPath(tool))}`,
      `Engine: ${REPO_URL}/blob/main/${tool.engine}`,
      '',
      copy.intro,
      '',
      ...copy.methodology.map((m, i) => `${i + 1}. ${m}`),
    );
  }

  sections.push('', '## Engineering Guides (English Primary Edition)');
  for (const g of GUIDES) {
    const entry = await getEntry('guides', `en/${g.slug}`);
    if (!entry) continue;
    sections.push(
      '',
      `### ${entry.data.title}`,
      `URL: ${absoluteUrl(guidePath(g.slug))}`,
      `Published: ${g.published}`,
      '',
      entry.body ?? '',
    );
  }

  return textResponse(`${sections.join('\n')}\n`);
};
