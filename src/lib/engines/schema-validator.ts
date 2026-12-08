/**
 * FIG. 06 — JSON Schema & Structured Output ABI Validator (pure browser engine).
 *
 * Evaluates standalone JSON Schemas, MCP `tools/list` manifests, and provider request payloads
 * against version-pinned static compatibility rules for OpenAI, Anthropic, and Google Gemini
 * (exact rule & diagnostic parity with https://github.com/SinaEstavi/model-abi-diff).
 *
 * Zero Node.js imports, zero network calls, zero runtime dependencies.
 */
import { parseArtifactObject } from './abi/parse-object.ts';
import { evaluateArtifact } from './abi/rules/index.ts';
import {
  ALL_API_SURFACES,
  DEFAULT_TARGET_SURFACES,
  HEURISTIC_DISCLAIMER,
  PACKAGE_NAME,
  PACKAGE_VERSION,
  REPOSITORY_URL,
  type ApiSurface,
  type ArtifactReport,
  type ClassificationCounts,
  type JsonObject,
  type ParsedArtifact,
  type ProviderId,
  type ScanReport,
  type SurfaceSummary,
} from './abi/types.ts';

export * from './abi/types.ts';
export * from './abi/json-pointer.ts';
export * from './abi/complexity.ts';
export * from './abi/parse-object.ts';
export * from './abi/rules/index.ts';
export { OPENAI_RULES } from './abi/rules/openai.ts';
export { ANTHROPIC_RULES } from './abi/rules/anthropic.ts';
export { GEMINI_RULES } from './abi/rules/gemini.ts';

export const MAX_INPUT_BYTES = 262_144;
/** Backwards-compatible alias for the 256 KB UTF-8 input cap. */
export const MAX_INPUT_CHARS = MAX_INPUT_BYTES;

const UTF8_ENCODER = new TextEncoder();

/**
 * Checks whether `rawText` exceeds the 256 KB (262,144-byte) UTF-8 input cap.
 * UTF-8 byte length is always >= UTF-16 code-unit length, so huge pastes reject in O(1)
 * before allocating a Uint8Array via TextEncoder.
 */
export function exceedsInputByteLimit(rawText: string): boolean {
  return rawText.length > MAX_INPUT_BYTES || UTF8_ENCODER.encode(rawText).length > MAX_INPUT_BYTES;
}

export interface BrowserScanOptions {
  readonly targets?: readonly ApiSurface[];
  readonly assumeStrict?: boolean;
  readonly virtualName?: string;
}

export interface BrowserScanResult {
  readonly ok: true;
  readonly artifact: ParsedArtifact;
  readonly report: ScanReport;
  readonly artifactReport: ArtifactReport;
}

export type ScanErrorCode = 'empty' | 'too-large' | 'invalid-json' | 'unrecognized-artifact';

export interface BrowserScanError {
  readonly ok: false;
  readonly errorCode: ScanErrorCode;
  readonly parseMessage?: string;
}

export type BrowserScanOutcome = BrowserScanResult | BrowserScanError;

export function surfaceToProvider(surface: ApiSurface): ProviderId {
  if (surface.startsWith('openai-')) return 'openai';
  if (surface.startsWith('anthropic-')) return 'anthropic';
  return 'gemini';
}

export function scanArtifacts(
  artifacts: readonly ParsedArtifact[],
  options: { readonly targets?: readonly ApiSurface[]; readonly assumeStrict?: boolean } = {},
): ScanReport {
  // Intentional: an explicit empty `targets: []` evaluates 0 surfaces and returns 0 diagnostics
  // so users can toggle target API surfaces off cleanly in the browser UI.
  const targets =
    options.targets !== undefined
      ? Array.from(new Set(options.targets))
      : [...DEFAULT_TARGET_SURFACES];

  const evalOptions =
    options.assumeStrict !== undefined ? { assumeStrict: options.assumeStrict } : {};
  const artifactReports: ArtifactReport[] = artifacts.map((artifact) =>
    evaluateArtifact(artifact, targets, evalOptions),
  );

  let rejectCount = 0;
  let silentStripCount = 0;
  let unknownCount = 0;
  let schemaCount = 0;

  const surfaceBuckets = new Map<
    ApiSurface,
    { REJECT: number; SILENT_STRIP: number; UNKNOWN: number }
  >();
  for (const surface of targets) {
    surfaceBuckets.set(surface, { REJECT: 0, SILENT_STRIP: 0, UNKNOWN: 0 });
  }

  for (const report of artifactReports) {
    schemaCount += report.schemas.length;
    for (const diag of report.diagnostics) {
      if (diag.classification === 'REJECT') rejectCount += 1;
      else if (diag.classification === 'SILENT_STRIP') silentStripCount += 1;
      else unknownCount += 1;

      const bucket = surfaceBuckets.get(diag.apiSurface);
      if (bucket) {
        bucket[diag.classification] += 1;
      }
    }
  }

  const counts: ClassificationCounts = {
    REJECT: rejectCount,
    SILENT_STRIP: silentStripCount,
    UNKNOWN: unknownCount,
  };

  const bySurface: SurfaceSummary[] = targets.map((surface) => {
    const bucket = surfaceBuckets.get(surface) ?? { REJECT: 0, SILENT_STRIP: 0, UNKNOWN: 0 };
    return {
      provider: surfaceToProvider(surface),
      apiSurface: surface,
      REJECT: bucket.REJECT,
      SILENT_STRIP: bucket.SILENT_STRIP,
      UNKNOWN: bucket.UNKNOWN,
      total: bucket.REJECT + bucket.SILENT_STRIP + bucket.UNKNOWN,
    };
  });

  return {
    tool: PACKAGE_NAME,
    version: PACKAGE_VERSION,
    disclaimer: HEURISTIC_DISCLAIMER,
    generatedAt: new Date().toISOString(),
    targets,
    artifacts: artifactReports,
    summary: {
      artifactCount: artifactReports.length,
      schemaCount,
      counts,
      bySurface,
      totalDiagnostics: rejectCount + silentStripCount + unknownCount,
    },
  };
}

export function scanParsedObject(
  parsed: unknown,
  options: BrowserScanOptions = {},
): BrowserScanOutcome {
  try {
    const artifact = parseArtifactObject(parsed, options.virtualName ?? 'input.json');
    if (!artifact) {
      return { ok: false, errorCode: 'unrecognized-artifact' };
    }
    const report = scanArtifacts([artifact], {
      targets: options.targets,
      assumeStrict: options.assumeStrict,
    });
    return {
      ok: true,
      artifact,
      report,
      artifactReport: report.artifacts[0],
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'unrecognized-artifact',
      parseMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export function scanSchemaText(
  rawText: string,
  options: BrowserScanOptions = {},
): BrowserScanOutcome {
  if (exceedsInputByteLimit(rawText)) {
    return { ok: false, errorCode: 'too-large' };
  }
  const trimmed = rawText.trim();
  if (trimmed === '') {
    return { ok: false, errorCode: 'empty' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      errorCode: 'invalid-json',
      parseMessage: err instanceof Error ? err.message : String(err),
    };
  }
  return scanParsedObject(parsed, options);
}

/** Builds a nested object chain of exact depth `levels` (each node has additionalProperties: false). */
function buildNestedObjectChain(levels: number): JsonObject {
  let inner: JsonObject = { type: 'string' };
  for (let i = levels; i >= 1; i -= 1) {
    const key = `level${i}`;
    inner = {
      type: 'object',
      additionalProperties: false,
      properties: { [key]: inner },
      required: [key],
    };
  }
  return inner;
}

export type SchemaPresetId = 'ecommerce' | 'mcp' | 'multifeature' | 'stress';

export const SCHEMA_PRESET_IDS: readonly SchemaPresetId[] = [
  'ecommerce',
  'mcp',
  'multifeature',
  'stress',
] as const;

export const SCHEMA_PRESET_OBJECTS: Readonly<Record<SchemaPresetId, JsonObject>> = {
  ecommerce: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'OrderFulfillment',
    type: 'object',
    additionalProperties: false,
    properties: {
      sku: {
        type: 'string',
        minLength: 3,
        maxLength: 32,
      },
      currency: {
        type: 'string',
        enum: ['GBP', 'USD', 'EUR'],
        default: 'GBP',
      },
      quantity: {
        type: 'integer',
        minimum: 1,
        maximum: 100,
      },
      customerEmail: {
        type: 'string',
        format: 'email',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        minItems: 2,
        uniqueItems: true,
      },
      metadata: {
        type: 'object',
        additionalProperties: false,
        minProperties: 1,
        properties: {
          warehouse: { type: 'string' },
        },
        required: ['warehouse'],
      },
      promoCode: {
        type: 'string',
        description: 'Optional field: natively allowed by Anthropic, rejected in OpenAI strict unless nullable + required.',
      },
    },
    required: ['sku', 'currency', 'quantity', 'customerEmail', 'tags', 'metadata'],
  },

  mcp: {
    tools: [
      {
        name: 'search_catalog',
        description: 'Search product inventory with optional filters and recursive filter groups.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              minLength: 2,
            },
            limit: {
              type: 'integer',
              minimum: 1,
              maximum: 50,
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              uniqueItems: true,
            },
            filter: {
              $ref: '#/$defs/FilterNode',
              description: 'Sibling description next to $ref triggers OpenAI strict rejection.',
            },
          },
          required: ['query'],
          $defs: {
            FilterNode: {
              type: 'object',
              additionalProperties: false,
              properties: {
                field: { type: 'string' },
                value: { type: 'string' },
                next: {
                  anyOf: [{ $ref: '#/$defs/FilterNode' }, { type: 'null' }],
                },
              },
              required: ['field', 'value', 'next'],
            },
          },
        },
      },
      {
        name: 'create_ticket',
        strict: true,
        description: 'Create a customer support ticket.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            subject: { type: 'string', maxLength: 140 },
            priority: { type: 'string', enum: ['low', 'normal', 'high'] },
          },
          required: ['subject', 'priority'],
        },
      },
    ],
  },

  multifeature: {
    model: 'claude-sonnet-4-6',
    thinking: {
      type: 'enabled',
      budget_tokens: 4096,
    },
    tool_choice: {
      type: 'any',
    },
    tools: [
      {
        name: 'lookup_invoice',
        description: 'Retrieve an invoice record by ID.',
        input_schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            invoice_id: {
              type: 'string',
              minLength: 4,
            },
            include_lines: {
              type: 'boolean',
            },
          },
          required: ['invoice_id'],
        },
      },
    ],
    output_config: {
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            invoice_id: { type: 'string' },
            total_gbp: { type: 'number', minimum: 0 },
            summary: { type: 'string', maxLength: 240 },
          },
          required: ['invoice_id', 'total_gbp'],
        },
      },
    },
  },

  stress: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Depth11AndUnboundedCycleStress',
    type: 'object',
    additionalProperties: false,
    properties: {
      deepChain: buildNestedObjectChain(10),
      cyclicNode: {
        $ref: '#/$defs/UnboundedNode',
      },
    },
    required: ['deepChain', 'cyclicNode'],
    $defs: {
      UnboundedNode: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          next: { $ref: '#/$defs/UnboundedNode' },
        },
        required: ['id', 'next'],
      },
    },
  },
};

export const SCHEMA_PRESETS: Readonly<Record<SchemaPresetId, string>> = {
  ecommerce: JSON.stringify(SCHEMA_PRESET_OBJECTS.ecommerce, null, 2),
  mcp: JSON.stringify(SCHEMA_PRESET_OBJECTS.mcp, null, 2),
  multifeature: JSON.stringify(SCHEMA_PRESET_OBJECTS.multifeature, null, 2),
  stress: JSON.stringify(SCHEMA_PRESET_OBJECTS.stress, null, 2),
};

export { ALL_API_SURFACES, DEFAULT_TARGET_SURFACES, REPOSITORY_URL };
