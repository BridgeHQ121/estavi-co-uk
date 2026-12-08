/**
 * Single source of truth for every instrument on the site: live tools, planned tools, and the
 * guide that explains each one. The home page, the roadmap, the sitemap and llms.txt all read
 * this list. To propose a tool, add an entry with status 'planned' and its copy in
 * src/lib/i18n/*.ts under `registry.<id>` (see README → Contributing).
 */
export type ToolStatus = 'live' | 'building' | 'planned';

export interface ToolEntry {
  id: ToolId;
  /** Figure number shown on plates, e.g. FIG. 01. */
  fig: string;
  status: ToolStatus;
  /** Route segment under /tools/ for live tools. */
  slug?: string;
  /** Engine module (repository path), for contributors. */
  engine?: string;
  /** Slug of the explanatory guide. */
  guide?: GuideSlug;
  /** ISO date the tool went live. */
  since?: string;
  /** Short technical tags, untranslated (they are identifiers). */
  tags: readonly string[];
}

export const GUIDE_SLUGS = ['persian-english-token-economics', 'backpropagation-chain-rule-visualized', 'merkle-trees-verifiable-logs'] as const;
export type GuideSlug = (typeof GUIDE_SLUGS)[number];

export const TOOL_IDS = ['token-cost', 'neural-autograd', 'merkle-verifier', 'context-budgeter', 'attention-heads', 'schema-validator', 'token-bucket'] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export const TOOLS: readonly ToolEntry[] = [
  {
    id: 'token-cost',
    fig: '01',
    status: 'live',
    slug: 'token-cost',
    engine: 'src/lib/engines/tokenizer.ts',
    guide: 'persian-english-token-economics',
    since: '2026-12-04',
    tags: ['BPE', 'UTF-8', 'o200k', 'cl100k', 'SentencePiece'],
  },
  {
    id: 'neural-autograd',
    fig: '02',
    status: 'live',
    slug: 'neural-autograd',
    engine: 'src/lib/engines/autograd.ts',
    guide: 'backpropagation-chain-rule-visualized',
    since: '2026-12-04',
    tags: ['autograd', 'MLP', 'tanh', 'SGD'],
  },
  {
    id: 'merkle-verifier',
    fig: '03',
    status: 'live',
    slug: 'merkle-verifier',
    engine: 'src/lib/engines/merkle.ts',
    guide: 'merkle-trees-verifiable-logs',
    since: '2026-12-04',
    tags: ['SHA-256', 'RFC 6962', 'Web Crypto'],
  },
  { id: 'context-budgeter', fig: '04', status: 'planned', tags: ['context window', 'RAG'] },
  { id: 'attention-heads', fig: '05', status: 'planned', tags: ['attention', 'softmax'] },
  {
    id: 'schema-validator',
    fig: '06',
    status: 'live',
    slug: 'schema-validator',
    engine: 'src/lib/engines/schema-validator.ts',
    since: '2026-12-08',
    tags: ['JSON Schema', 'MCP', 'OpenAI', 'Anthropic', 'Gemini'],
  },
  { id: 'token-bucket', fig: '07', status: 'planned', tags: ['rate limiting', '429'] },
];

export const LIVE_TOOLS = TOOLS.filter((t): t is ToolEntry & { slug: string } => t.status === 'live' && !!t.slug);

export function toolBySlug(slug: string): ToolEntry | undefined {
  return TOOLS.find((t) => t.slug === slug);
}

export function toolPath(t: ToolEntry): string {
  return `/tools/${t.slug}/`;
}

export function guidePath(slug: GuideSlug): string {
  return `/guides/${slug}/`;
}

/** Guide publication metadata (language-neutral). */
export const GUIDES: ReadonlyArray<{ slug: GuideSlug; tool: ToolId; published: string; updated: string }> = [
  { slug: 'persian-english-token-economics', tool: 'token-cost', published: '2026-12-04', updated: '2026-12-04' },
  { slug: 'backpropagation-chain-rule-visualized', tool: 'neural-autograd', published: '2026-12-04', updated: '2026-12-04' },
  { slug: 'merkle-trees-verifiable-logs', tool: 'merkle-verifier', published: '2026-12-04', updated: '2026-12-04' },
];
