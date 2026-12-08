import { analyzeSchemaComplexity } from '../complexity.ts';
import {
  ALL_API_SURFACES,
  DEFAULT_TARGET_SURFACES,
  PROVIDER_DEFAULT_SURFACE,
  type ApiSurface,
  type ArtifactReport,
  type ComplexityMetrics,
  type Diagnostic,
  type EvaluateOptions,
  type ParsedArtifact,
  type RuleMetadata,
  type SchemaMetricSummary,
} from '../types.ts';
import { ANTHROPIC_RULES, evaluateAnthropic } from './anthropic.ts';
import { GEMINI_RULES, evaluateGemini } from './gemini.ts';
import { OPENAI_RULES, evaluateOpenAi } from './openai.ts';

export const ALL_RULES: readonly RuleMetadata[] = [
  ...OPENAI_RULES,
  ...ANTHROPIC_RULES,
  ...GEMINI_RULES,
];

const RULE_BY_ID = new Map<string, RuleMetadata>(ALL_RULES.map((r) => [r.id, r]));

export function getRuleById(id: string): RuleMetadata | undefined {
  return RULE_BY_ID.get(id);
}

const VALID_SURFACE_SET = new Set<string>(ALL_API_SURFACES);

export function resolveTargetSurfaces(rawTargets?: string): ApiSurface[] {
  if (!rawTargets || rawTargets.trim() === '') {
    return [...DEFAULT_TARGET_SURFACES];
  }

  const resolved: ApiSurface[] = [];
  const seen = new Set<ApiSurface>();

  const add = (surface: ApiSurface): void => {
    if (!seen.has(surface)) {
      seen.add(surface);
      resolved.push(surface);
    }
  };

  for (const token of rawTargets.split(',')) {
    const normalized = token.trim().toLowerCase();
    if (normalized === '') {
      continue;
    }
    if (normalized === 'all') {
      for (const s of ALL_API_SURFACES) {
        add(s);
      }
    } else if (normalized === 'openai' || normalized === 'anthropic' || normalized === 'gemini') {
      add(PROVIDER_DEFAULT_SURFACE[normalized]);
    } else if (VALID_SURFACE_SET.has(normalized)) {
      add(normalized as ApiSurface);
    } else {
      throw new Error(
        `Unknown target "${token.trim()}". Expected provider (openai, anthropic, gemini), "all", or API surface (${ALL_API_SURFACES.join(', ')}).`,
      );
    }
  }

  if (resolved.length === 0) {
    throw new Error('No valid target providers or API surfaces were specified.');
  }

  return resolved;
}

export function evaluateArtifact(
  artifact: ParsedArtifact,
  targets: readonly ApiSurface[],
  options: EvaluateOptions = {},
): ArtifactReport {
  const complexityByPointer = new Map<string, ComplexityMetrics>();
  const schemas: SchemaMetricSummary[] = [];

  for (const extracted of artifact.schemas) {
    const metrics = analyzeSchemaComplexity(extracted.schema, extracted.pointerPrefix);
    complexityByPointer.set(extracted.pointerPrefix, metrics);
    schemas.push({
      name: extracted.name,
      role: extracted.role,
      pointerPrefix: extracted.pointerPrefix === '' ? '/' : extracted.pointerPrefix,
      metrics,
    });
  }

  const diagnostics: Diagnostic[] = [];

  for (const surface of targets) {
    switch (surface) {
      case 'openai-responses-strict':
      case 'openai-chat-strict':
        diagnostics.push(...evaluateOpenAi(artifact, surface, complexityByPointer, options));
        break;
      case 'anthropic-messages-output-config':
      case 'anthropic-tools-strict':
        diagnostics.push(...evaluateAnthropic(artifact, surface, complexityByPointer, options));
        break;
      case 'gemini-interactions-2026-05':
      case 'gemini-generate-content-legacy':
        diagnostics.push(...evaluateGemini(artifact, surface, complexityByPointer));
        break;
    }
  }

  return {
    filePath: artifact.filePath,
    kind: artifact.kind,
    schemas,
    diagnostics,
  };
}
