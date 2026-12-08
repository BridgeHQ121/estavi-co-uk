import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ALL_API_SURFACES,
  DEFAULT_TARGET_SURFACES,
  MAX_ESCAPE_STEPS,
  MAX_INPUT_BYTES,
  MAX_INPUT_CHARS,
  MAX_WALK_DEPTH,
  MAX_WALK_NODES,
  SCHEMA_PRESET_IDS,
  SCHEMA_PRESET_OBJECTS,
  SCHEMA_PRESETS,
  analyzeSchemaComplexity,
  evaluateArtifact,
  formatJsonPreview,
  parseArtifactObject,
  resolveLocalRef,
  scanParsedObject,
  scanSchemaText,
  walkSchemaNodes,
  type ApiSurface,
  type Diagnostic,
  type JsonObject,
} from '../src/lib/engines/schema-validator.ts';

function nestedChain(depth: number): JsonObject {
  let node: JsonObject = { type: 'string' };
  for (let i = depth; i >= 1; i -= 1) {
    const key = `k${i}`;
    node = {
      type: 'object',
      additionalProperties: false,
      properties: { [key]: node },
      required: [key],
    };
  }
  return node;
}

function diagnosticSignature(diags: readonly Diagnostic[]): string[] {
  return diags.map(
    (d) => `${d.apiSurface}|${d.ruleId}|${d.classification}|${d.jsonPointer}|${d.modelFamily}`,
  );
}

test('browser engine files have zero node:* imports and zero Node globals', () => {
  const engineRoot = path.resolve(process.cwd(), 'src/lib/engines');
  const files = [
    path.join(engineRoot, 'schema-validator.ts'),
    path.join(engineRoot, 'abi/types.ts'),
    path.join(engineRoot, 'abi/json-pointer.ts'),
    path.join(engineRoot, 'abi/complexity.ts'),
    path.join(engineRoot, 'abi/parse-object.ts'),
    path.join(engineRoot, 'abi/rules/index.ts'),
    path.join(engineRoot, 'abi/rules/openai.ts'),
    path.join(engineRoot, 'abi/rules/anthropic.ts'),
    path.join(engineRoot, 'abi/rules/gemini.ts'),
  ];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!/from\s+['"]node:/.test(src), `${file} must not import node:* modules`);
    assert.ok(!/\bprocess\./.test(src), `${file} must not reference Node process global`);
    assert.ok(!/\bBuffer\./.test(src), `${file} must not reference Node Buffer global`);
  }
});

test('all 4 curated presets parse cleanly and trigger expected cross-provider diagnostics', () => {
  // 1. Strict E-Commerce Schema
  const ecom = scanSchemaText(SCHEMA_PRESETS.ecommerce);
  assert.equal(ecom.ok, true);
  if (!ecom.ok) return;
  assert.equal(ecom.artifact.kind, 'json-schema');
  const ecomIds = new Set(ecom.artifactReport.diagnostics.map((d) => d.ruleId));
  assert.ok(ecomIds.has('OPENAI-RESP-002'), 'OpenAI rejects optional promoCode');
  assert.ok(ecomIds.has('OPENAI-RESP-004'), 'OpenAI rejects default keyword');
  assert.ok(ecomIds.has('OPENAI-RESP-008'), 'OpenAI SILENT_STRIP on minLength/maxLength/uniqueItems/minProperties');
  assert.ok(!ecomIds.has('ANTHROPIC-OUT-002'), 'Anthropic natively allows optional promoCode');
  assert.ok(ecomIds.has('ANTHROPIC-OUT-004'), 'Anthropic SILENT_STRIP on minItems: 2 / minLength / minimum');
  assert.ok(ecomIds.has('GEMINI-INT-002'), 'Gemini SILENT_STRIP on minLength/maxLength/uniqueItems/minProperties');
  assert.ok(ecomIds.has('GEMINI-INT-007'), 'Gemini UNKNOWN on format: "email"');

  // 2. MCP tools/list manifest
  const mcpDefault = scanSchemaText(SCHEMA_PRESETS.mcp, {
    targets: ['openai-chat-strict', 'anthropic-tools-strict', 'gemini-interactions-2026-05'],
    assumeStrict: false,
  });
  assert.equal(mcpDefault.ok, true);
  if (!mcpDefault.ok) return;
  assert.equal(mcpDefault.artifact.kind, 'mcp-tools-list');
  assert.equal(mcpDefault.artifact.schemas.length, 2);

  const mcpStrict = scanSchemaText(SCHEMA_PRESETS.mcp, {
    targets: ['openai-chat-strict', 'anthropic-tools-strict', 'gemini-interactions-2026-05'],
    assumeStrict: true,
  });
  assert.equal(mcpStrict.ok, true);
  if (!mcpStrict.ok) return;
  // Untagged search_catalog strict violations promote from UNKNOWN -> REJECT when assumeStrict=true
  assert.ok(
    mcpStrict.report.summary.counts.REJECT > mcpDefault.report.summary.counts.REJECT,
    'assumeStrict=true promotes untagged tool violations from UNKNOWN to REJECT',
  );
  assert.ok(
    mcpDefault.artifactReport.diagnostics.some(
      (d) => d.ruleId === 'ANTHROPIC-TOOL-010' && d.classification === 'UNKNOWN',
    ),
    'Anthropic flags bounded recursive $ref as UNKNOWN',
  );
  assert.ok(
    !mcpDefault.artifactReport.diagnostics.some((d) => d.ruleId === 'GEMINI-INT-003'),
    'Gemini Interactions allows bounded recursive $ref without REJECT',
  );

  // 3. Multi-Feature Request (thinking + tools + output_config)
  const multi = scanSchemaText(SCHEMA_PRESETS.multifeature);
  assert.equal(multi.ok, true);
  if (!multi.ok) return;
  assert.equal(multi.artifact.kind, 'provider-request');
  const multiIds = new Set(multi.artifactReport.diagnostics.map((d) => d.ruleId));
  assert.ok(multiIds.has('OPENAI-RESP-015'), 'OpenAI rejects Anthropic output_config');
  assert.ok(multiIds.has('ANTHROPIC-OUT-005'), 'Anthropic rejects thinking + forced tool_choice');
  assert.ok(multiIds.has('ANTHROPIC-OUT-006'), 'Anthropic warns UNKNOWN on thinking + tools + output_config');
  assert.ok(multiIds.has('GEMINI-INT-001'), 'Gemini Interactions rejects Anthropic output_config');
  assert.ok(multiIds.has('GEMINI-INT-006'), 'Gemini Interactions warns UNKNOWN on non-Gemini model with tools + structured output');

  // 4. OpenAI Nesting Depth 11 + Unbounded Cycle Stress Test
  const stress = scanSchemaText(SCHEMA_PRESETS.stress);
  assert.equal(stress.ok, true);
  if (!stress.ok) return;
  assert.equal(stress.artifact.kind, 'json-schema');
  assert.equal(stress.artifactReport.schemas[0].metrics.maxDepth, 11);
  const stressIds = new Set(stress.artifactReport.diagnostics.map((d) => d.ruleId));
  assert.ok(stressIds.has('OPENAI-RESP-006'), 'OpenAI rejects nesting depth 11 (> 10)');
  assert.ok(stressIds.has('ANTHROPIC-OUT-003'), 'Anthropic rejects unbounded cycle');
  assert.ok(stressIds.has('GEMINI-INT-003'), 'Gemini rejects unbounded required recursion');
});

test('OpenAI official boundaries: nesting depth 10 vs 11, properties 5000, enums 1000, single large enum > 250 / > 15000 chars', () => {
  const depth10 = scanParsedObject(nestedChain(10), { targets: ['openai-responses-strict'] });
  assert.equal(depth10.ok, true);
  if (depth10.ok) {
    assert.equal(depth10.artifactReport.schemas[0].metrics.maxDepth, 10);
    assert.equal(
      depth10.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-006').length,
      0,
      'depth 10 must pass OpenAI nesting limit',
    );
  }

  const depth11 = scanParsedObject(nestedChain(11), { targets: ['openai-responses-strict'] });
  assert.equal(depth11.ok, true);
  if (depth11.ok) {
    assert.equal(depth11.artifactReport.schemas[0].metrics.maxDepth, 11);
    assert.equal(
      depth11.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-006').length,
      1,
      'depth 11 must trigger OPENAI-RESP-006',
    );
  }

  // Single string enum with 251 values x 61 chars = 15,311 chars (> 15,000 limit)
  const bigEnumValues = Array.from({ length: 251 }, (_, i) => `val_${String(i).padStart(4, '0')}_${'x'.repeat(52)}`);
  const bigEnumSchema: JsonObject = {
    type: 'object',
    additionalProperties: false,
    properties: { code: { type: 'string', enum: bigEnumValues } },
    required: ['code'],
  };
  const bigEnumRes = scanParsedObject(bigEnumSchema, { targets: ['openai-responses-strict'] });
  assert.equal(bigEnumRes.ok, true);
  if (bigEnumRes.ok) {
    assert.ok(
      bigEnumRes.artifactReport.diagnostics.some(
        (d) => d.ruleId === 'OPENAI-RESP-011' && d.jsonPointer === '/properties/code/enum',
      ),
      'single string enum > 250 values and > 15,000 chars triggers OPENAI-RESP-011',
    );
  }

  // 250 values x 65 chars = 16,250 chars does NOT trip the >250 single-enum threshold (and <120,000 total)
  const boundaryEnumValues = Array.from({ length: 250 }, (_, i) => `val_${String(i).padStart(4, '0')}_${'y'.repeat(56)}`);
  const okEnumRes = scanParsedObject(
    {
      type: 'object',
      additionalProperties: false,
      properties: { code: { type: 'string', enum: boundaryEnumValues } },
      required: ['code'],
    },
    { targets: ['openai-responses-strict'] },
  );
  assert.equal(okEnumRes.ok, true);
  if (okEnumRes.ok) {
    assert.equal(
      okEnumRes.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length,
      0,
    );
  }

  // 5,000 properties OK vs 5,001 triggers OPENAI-RESP-011
  const makePropsSchema = (count: number): JsonObject => {
    const props: JsonObject = {};
    const req: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const k = `p${i}`;
      props[k] = { type: 'string' };
      req.push(k);
    }
    return { type: 'object', additionalProperties: false, properties: props, required: req };
  };
  const props5000 = scanParsedObject(makePropsSchema(5_000), { targets: ['openai-responses-strict'] });
  const props5001 = scanParsedObject(makePropsSchema(5_001), { targets: ['openai-responses-strict'] });
  assert.equal(props5000.ok && props5001.ok, true);
  if (props5000.ok && props5001.ok) {
    assert.equal(props5000.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 0);
    assert.equal(props5001.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 1);
  }

  // 1,000 total enum values OK vs 1,001 triggers OPENAI-RESP-011 (split across 5 small enums of <= 250 each)
  const makeEnumsSchema = (total: number): JsonObject => {
    const props: JsonObject = {};
    const req: string[] = [];
    let remaining = total;
    let group = 0;
    while (remaining > 0) {
      const batch = Math.min(200, remaining);
      const k = `e${group}`;
      props[k] = { type: 'string', enum: Array.from({ length: batch }, (_, i) => `v${group}_${i}`) };
      req.push(k);
      remaining -= batch;
      group += 1;
    }
    return { type: 'object', additionalProperties: false, properties: props, required: req };
  };
  const enums1000 = scanParsedObject(makeEnumsSchema(1_000), { targets: ['openai-responses-strict'] });
  const enums1001 = scanParsedObject(makeEnumsSchema(1_001), { targets: ['openai-responses-strict'] });
  assert.equal(enums1000.ok && enums1001.ok, true);
  if (enums1000.ok && enums1001.ok) {
    assert.equal(enums1000.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 0);
    assert.equal(enums1001.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 1);
  }

  // 120,000 aggregate string chars OK vs 120,001 triggers OPENAI-RESP-011
  const makeStrCharsSchema = (totalChars: number): JsonObject => {
    // 10 properties named "s0".."s9" (2 chars each = 20 chars) + const string values
    const props: JsonObject = {};
    const req: string[] = [];
    let remaining = totalChars - 20;
    for (let i = 0; i < 10; i += 1) {
      const k = `s${i}`;
      const len = i === 9 ? remaining : Math.floor(remaining / (10 - i));
      remaining -= len;
      props[k] = { type: 'string', const: 'a'.repeat(len) };
      req.push(k);
    }
    return { type: 'object', additionalProperties: false, properties: props, required: req };
  };
  const chars120k = scanParsedObject(makeStrCharsSchema(120_000), { targets: ['openai-responses-strict'] });
  const chars120k1 = scanParsedObject(makeStrCharsSchema(120_001), { targets: ['openai-responses-strict'] });
  assert.equal(chars120k.ok && chars120k1.ok, true);
  if (chars120k.ok && chars120k1.ok) {
    assert.equal(chars120k.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 0);
    assert.equal(chars120k1.artifactReport.diagnostics.filter((d) => d.ruleId === 'OPENAI-RESP-011').length, 1);
  }
});

test('Anthropic allows optional properties, rejects undeclared required keys, pins modelFamily claude-4+', () => {
  const validOptional: JsonObject = {
    type: 'object',
    additionalProperties: false,
    properties: { id: { type: 'string' }, note: { type: 'string' } },
    required: ['id'],
  };
  const resOk = scanParsedObject(validOptional, { targets: ['anthropic-messages-output-config'] });
  assert.equal(resOk.ok, true);
  if (resOk.ok) {
    assert.equal(resOk.artifactReport.diagnostics.length, 0);
  }

  const undeclaredReq: JsonObject = {
    type: 'object',
    additionalProperties: false,
    properties: { id: { type: 'string' } },
    required: ['id', 'ghost'],
  };
  const resBad = scanParsedObject(undeclaredReq, { targets: ['anthropic-messages-output-config'] });
  assert.equal(resBad.ok, true);
  if (resBad.ok) {
    const d = resBad.artifactReport.diagnostics.find((x) => x.ruleId === 'ANTHROPIC-OUT-002');
    assert.ok(d, 'undeclared required key must trigger ANTHROPIC-OUT-002');
    assert.equal(d.classification, 'REJECT');
    assert.equal(d.modelFamily, 'claude-4+');
  }
});

test('Gemini Interactions 2026-05-20 flags all 8 SILENT_STRIP keywords and legacy response_schema', () => {
  const stripSchema: JsonObject = {
    type: 'object',
    minProperties: 1,
    maxProperties: 5,
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 50 },
      items: {
        type: 'array',
        items: { type: 'string' },
        uniqueItems: true,
        contains: { type: 'string' },
        minContains: 1,
        maxContains: 3,
      },
    },
    required: ['name'],
  };
  const res = scanParsedObject(stripSchema, { targets: ['gemini-interactions-2026-05'] });
  assert.equal(res.ok, true);
  if (res.ok) {
    const pointers = new Set(
      res.artifactReport.diagnostics
        .filter((d) => d.ruleId === 'GEMINI-INT-002' && d.classification === 'SILENT_STRIP')
        .map((d) => d.jsonPointer),
    );
    for (const expected of [
      '/minProperties',
      '/maxProperties',
      '/properties/name/minLength',
      '/properties/name/maxLength',
      '/properties/items/uniqueItems',
      '/properties/items/contains',
      '/properties/items/minContains',
      '/properties/items/maxContains',
    ]) {
      assert.ok(pointers.has(expected), `expected SILENT_STRIP at ${expected}`);
    }
  }

  const legacyReq = scanParsedObject(
    {
      model: 'gemini-3.8-flash',
      response_mime_type: 'application/json',
      response_schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
    },
    { targets: ['gemini-interactions-2026-05'] },
  );
  assert.equal(legacyReq.ok, true);
  if (legacyReq.ok) {
    const int001 = legacyReq.artifactReport.diagnostics.filter((d) => d.ruleId === 'GEMINI-INT-001');
    assert.equal(int001.length, 2, 'flags both response_mime_type and response_schema');
  }
});

test('scanSchemaText handles empty, oversized, malformed JSON, unrecognized artifacts and empty targets safely', () => {
  assert.deepEqual(scanSchemaText('   '), { ok: false, errorCode: 'empty' });
  assert.deepEqual(scanSchemaText('x'.repeat(MAX_INPUT_CHARS + 1)), { ok: false, errorCode: 'too-large' });
  const badJson = scanSchemaText('{ invalid');
  assert.equal(badJson.ok, false);
  if (!badJson.ok) assert.equal(badJson.errorCode, 'invalid-json');
  assert.deepEqual(scanSchemaText('{"hello": "world"}'), { ok: false, errorCode: 'unrecognized-artifact' });
  assert.deepEqual(scanSchemaText('[1, 2, 3]'), { ok: false, errorCode: 'unrecognized-artifact' });
  assert.deepEqual(scanSchemaText('null'), { ok: false, errorCode: 'unrecognized-artifact' });

  const emptyTargets = scanSchemaText(SCHEMA_PRESETS.ecommerce, { targets: [] });
  assert.equal(emptyTargets.ok, true);
  if (emptyTargets.ok) {
    assert.equal(emptyTargets.report.targets.length, 0);
    assert.equal(emptyTargets.report.summary.totalDiagnostics, 0);
  }

  // Duplicate targets must be deduplicated without double-counting diagnostics or surface rows
  const single = scanSchemaText(SCHEMA_PRESETS.ecommerce, { targets: ['openai-responses-strict'] });
  const dup = scanSchemaText(SCHEMA_PRESETS.ecommerce, {
    targets: ['openai-responses-strict', 'openai-responses-strict'],
  });
  assert.equal(single.ok && dup.ok, true);
  if (single.ok && dup.ok) {
    assert.equal(dup.report.targets.length, 1);
    assert.equal(dup.report.summary.bySurface.length, 1);
    assert.equal(dup.report.summary.totalDiagnostics, single.report.summary.totalDiagnostics);
  }
});

test('CLI-vs-Browser Parity: identical rule IDs, classifications, modelFamily, and JSON pointers vs model-abi-diff/dist', async (t) => {
  const envOverride = process.env.MODEL_ABI_DIFF_DIST;
  if (envOverride === 'none') {
    t.skip('MODEL_ABI_DIFF_DIST=none (simulated CI skip)');
    return;
  }
  const candidates = (
    envOverride !== undefined
      ? [envOverride]
      : [
          path.resolve(process.cwd(), '../model-abi-diff/dist'),
          path.resolve(process.cwd(), '../../OSS/model-abi-diff/dist'),
        ]
  ).filter((p): p is string => Boolean(p));

  const cliRoot = candidates.find(
    (dir) =>
      fs.existsSync(path.join(dir, 'rules/index.js')) &&
      fs.existsSync(path.join(dir, 'parse-object.js')),
  );

  if (!cliRoot) {
    t.skip('Local sibling model-abi-diff/dist build not present (CI environment)');
    return;
  }

  const cliRulesPath = path.join(cliRoot, 'rules/index.js');
  const cliParsePath = path.join(cliRoot, 'parse-object.js');

  const cliRulesMod = (await import(pathToFileURL(cliRulesPath).href)) as {
    evaluateArtifact: typeof evaluateArtifact;
  };
  const cliParseMod = (await import(pathToFileURL(cliParsePath).href)) as {
    parseArtifactObject: typeof parseArtifactObject;
  };

  const fixtures: Array<{ name: string; payload: JsonObject }> = [
    ...SCHEMA_PRESET_IDS.map((id) => ({ name: `preset:${id}`, payload: SCHEMA_PRESET_OBJECTS[id] })),
    { name: 'boundary:openai-depth-10', payload: nestedChain(10) },
    { name: 'boundary:openai-depth-11', payload: nestedChain(11) },
    {
      name: 'boundary:anthropic-optional-vs-undeclared',
      payload: {
        type: 'object',
        additionalProperties: false,
        properties: { a: { type: 'string' }, b: { type: 'number' } },
        required: ['a', 'undeclaredKey'],
      },
    },
    {
      name: 'boundary:gemini-legacy-request',
      payload: {
        model: 'gemini-2.5-pro',
        response_mime_type: 'application/json',
        response_schema: {
          type: 'object',
          properties: {
            v: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'sibling' },
            arr: { type: 'array', prefixItems: [{ type: 'string' }], uniqueItems: true },
          },
          required: ['v'],
        },
        tools: [
          {
            function_declarations: [
              {
                name: 'get_quote',
                parameters: { type: 'object', properties: { sym: { type: 'string', minLength: 1 } }, required: ['sym'] },
              },
            ],
          },
        ],
      },
    },
  ];

  const surfaceSets: readonly (readonly ApiSurface[])[] = [DEFAULT_TARGET_SURFACES, ALL_API_SURFACES];

  for (const fixture of fixtures) {
    const browserArtifact = parseArtifactObject(fixture.payload, `${fixture.name}.json`);
    const cliArtifact = cliParseMod.parseArtifactObject(fixture.payload, `${fixture.name}.json`);
    assert.ok(browserArtifact && cliArtifact, `${fixture.name}: both parsers should accept fixture`);
    assert.equal(browserArtifact.kind, cliArtifact.kind, `${fixture.name}: artifact kind mismatch`);
    assert.equal(browserArtifact.schemas.length, cliArtifact.schemas.length, `${fixture.name}: schema count mismatch`);

    for (const targets of surfaceSets) {
      for (const assumeStrict of [false, true]) {
        const browserReport = evaluateArtifact(browserArtifact, targets, { assumeStrict });
        const cliReport = cliRulesMod.evaluateArtifact(cliArtifact, targets, { assumeStrict });

        assert.deepEqual(
          diagnosticSignature(browserReport.diagnostics),
          diagnosticSignature(cliReport.diagnostics),
          `${fixture.name} [surfaces=${targets.length}, assumeStrict=${assumeStrict}]: diagnostic parity mismatch`,
        );

        assert.deepEqual(
          browserReport.schemas.map((s) => s.metrics),
          cliReport.schemas.map((s) => s.metrics),
          `${fixture.name}: complexity metrics parity mismatch`,
        );
      }
    }
  }

  // Also verify complexity metrics helper directly on depth-11 stress fixture
  assert.equal(analyzeSchemaComplexity(SCHEMA_PRESET_OBJECTS.stress).maxDepth, 11);
});

test('DoS guards: deeply nested JSON (2,000+ levels of items, allOf, $defs and extreme 10,000 depth) never throws', () => {
  // 1. 2,200 levels of {"items": {"items": ...}} via JSON text and parsed object
  let deepItemsJson = '{"type":"string"}';
  for (let i = 0; i < 2_200; i += 1) {
    deepItemsJson = `{"type":"array","items":${deepItemsJson}}`;
  }
  const itemsTextOutcome = scanSchemaText(deepItemsJson, { targets: ALL_API_SURFACES });
  assert.equal(itemsTextOutcome.ok, true, '2,200-level items JSON text scans without throwing');
  if (itemsTextOutcome.ok) {
    assert.equal(itemsTextOutcome.artifactReport.schemas[0].metrics.truncated, true);
    assert.ok(itemsTextOutcome.artifactReport.schemas[0].metrics.maxDepth <= 64);
  }

  // Verify walkSchemaNodes respects MAX_WALK_DEPTH cap explicitly and reports truncation
  const parsedItems = JSON.parse(deepItemsJson) as JsonObject;
  let walkedCount = 0;
  const walkedTruncated = walkSchemaNodes(parsedItems, '', () => {
    walkedCount += 1;
  });
  assert.equal(walkedCount, MAX_WALK_DEPTH);
  assert.equal(walkedTruncated, true);

  // 2. 2,200 levels of combinators (allOf does not increment logical depth), $defs (resets logical depth to 0),
  //    not, contains, and patternProperties (traversed by walkSchemaNodes but not dfs) all mark truncated: true
  let deepAllOf: JsonObject = { type: 'string' };
  let deepDefs: JsonObject = { type: 'string' };
  let deepNot: JsonObject = { type: 'string' };
  let deepContains: JsonObject = { type: 'string' };
  let deepPatternProps: JsonObject = { type: 'string' };
  for (let i = 0; i < 600; i += 1) {
    deepAllOf = { allOf: [deepAllOf] };
    deepDefs = { $defs: { n: deepDefs } };
    deepNot = { type: 'object', not: deepNot };
    deepContains = { type: 'array', contains: deepContains };
    deepPatternProps = { patternProperties: { a: deepPatternProps } };
  }
  for (const [label, schema] of [
    ['allOf', deepAllOf],
    ['$defs', deepDefs],
    ['not', deepNot],
    ['contains', deepContains],
    ['patternProperties', deepPatternProps],
  ] as const) {
    const out = scanParsedObject(schema, { targets: ALL_API_SURFACES });
    assert.equal(out.ok, true, `600-level ${label} completes cleanly without stack overflow`);
    if (out.ok) {
      assert.equal(
        out.artifactReport.schemas[0].metrics.truncated,
        true,
        `600-level ${label} must propagate walkSchemaNodes truncation to metrics.truncated`,
      );
    }
  }

  // 3. Extreme depth (10,000 levels of items) built iteratively
  let extremeItems: JsonObject = { type: 'string' };
  for (let i = 0; i < 10_000; i += 1) {
    extremeItems = { type: 'array', items: extremeItems };
  }
  const extremeOutcome = scanParsedObject(extremeItems, { targets: ALL_API_SURFACES });
  assert.equal(extremeOutcome.ok, true, '10,000-level schema never throws RangeError');
  if (extremeOutcome.ok) {
    assert.equal(extremeOutcome.artifactReport.schemas[0].metrics.truncated, true);
  }

  // 4. Programmatic shared-reference JS object DAG finishes fast under MAX_WALK_NODES cap
  let dag: JsonObject = { type: 'string' };
  for (let i = 0; i < 25; i += 1) {
    dag = { allOf: [dag, dag] };
  }
  const dagStart = performance.now();
  const dagOutcome = scanParsedObject(dag, { targets: ALL_API_SURFACES });
  const dagElapsed = performance.now() - dagStart;
  assert.equal(dagOutcome.ok, true, '25-level JS object DAG completes cleanly without OOM or hang');
  assert.equal(MAX_WALK_NODES, 50_000);
  if (dagOutcome.ok) {
    assert.equal(dagOutcome.artifactReport.schemas[0].metrics.truncated, true);
  }
  assert.ok(dagElapsed < 1000, `JS object DAG must finish quickly, took ${dagElapsed.toFixed(1)}ms`);

  // 5. Nested additionalProperties / contains / default cannot amplify memory via unbounded JSON.stringify
  let nestedAp: JsonObject = { type: 'object', additionalProperties: false };
  for (let i = 0; i < 2_000; i += 1) {
    nestedAp = { type: 'object', additionalProperties: nestedAp };
  }
  const nestedApStr = JSON.stringify(nestedAp);
  assert.ok(nestedApStr.length < MAX_INPUT_BYTES);
  const apOutcome = scanSchemaText(nestedApStr, { targets: ALL_API_SURFACES });
  assert.equal(apOutcome.ok, true);
  if (apOutcome.ok) {
    const totalDetailChars = apOutcome.artifactReport.diagnostics.reduce(
      (sum, d) => sum + (d.detail?.length ?? 0),
      0,
    );
    assert.ok(
      totalDetailChars < 1_000_000,
      `nested additionalProperties detail strings must stay bounded (< 1 MB), got ${totalDetailChars}`,
    );
  }
  assert.equal(formatJsonPreview({ a: 1, b: 'ok' }), '{"a":1,"b":"ok"}');
  assert.equal(formatJsonPreview(false), 'false');
  assert.ok(formatJsonPreview('x'.repeat(10_000), 64).length <= 66);
});

test('DoS guards: diamond $ref graphs finish fast without hanging (MAX_ESCAPE_STEPS budget)', () => {
  assert.equal(MAX_ESCAPE_STEPS, 4096);

  // Variant A: 30-level required-property diamond referenced inside recursive anyOf (2^30 paths without step budget)
  const defsA: JsonObject = {};
  for (let i = 0; i < 30; i += 1) {
    defsA[`D${i}`] = {
      type: 'object',
      additionalProperties: false,
      properties: {
        left: { $ref: `#/$defs/D${i + 1}` },
        right: { $ref: `#/$defs/D${i + 1}` },
      },
      required: ['left', 'right'],
    };
  }
  defsA.D30 = { $ref: '#/$defs/Loop' };
  defsA.Loop = {
    anyOf: [{ $ref: '#/$defs/D0' }, { $ref: '#/$defs/Loop' }],
  };
  const diamondA: JsonObject = { $ref: '#/$defs/Loop', $defs: defsA };

  // Variant B: 28-level anyOf-branching diamond looping back to root
  const defsB: JsonObject = {};
  for (let i = 0; i < 28; i += 1) {
    defsB[`N${i}`] = {
      anyOf: [{ $ref: `#/$defs/N${i + 1}` }, { $ref: `#/$defs/N${i + 1}` }],
    };
  }
  defsB.N28 = { $ref: '#/$defs/N0' };
  const diamondB: JsonObject = { $ref: '#/$defs/N0', $defs: defsB };

  const start = performance.now();
  const resA = scanParsedObject(diamondA, { targets: ALL_API_SURFACES });
  const resB = scanParsedObject(diamondB, { targets: ALL_API_SURFACES });
  const elapsedMs = performance.now() - start;

  assert.equal(resA.ok, true);
  assert.equal(resB.ok, true);
  if (resA.ok) assert.equal(resA.artifactReport.schemas[0].metrics.truncated, true);
  if (resB.ok) assert.equal(resB.artifactReport.schemas[0].metrics.truncated, true);
  assert.ok(elapsedMs < 1000, `diamond $ref graphs must finish quickly, took ${elapsedMs.toFixed(1)}ms`);

  // Variant C: order-independence — a diamond earlier sibling exhausting MAX_ESCAPE_STEPS must NOT starve
  // a valid later escape branch (neither immediate { type: "null" } nor indirect $ref to SafeLeaf).
  const defsCBase: JsonObject = {};
  for (let i = 0; i < 20; i += 1) {
    defsCBase[`M${i}`] = {
      anyOf: [{ $ref: `#/$defs/M${i + 1}` }, { $ref: `#/$defs/M${i + 1}` }],
    };
  }
  defsCBase.M20 = { $ref: '#/$defs/Loop' };
  defsCBase.SafeLeaf = { type: 'string' };

  const diamondNullSecond: JsonObject = {
    $ref: '#/$defs/Loop',
    $defs: { ...defsCBase, Loop: { anyOf: [{ $ref: '#/$defs/M0' }, { type: 'null' }] } },
  };
  const diamondRefLeafSecond: JsonObject = {
    $ref: '#/$defs/Loop',
    $defs: { ...defsCBase, Loop: { anyOf: [{ $ref: '#/$defs/M0' }, { $ref: '#/$defs/SafeLeaf' }] } },
  };

  const resNullSecond = scanParsedObject(diamondNullSecond, { targets: ALL_API_SURFACES });
  const resRefLeafSecond = scanParsedObject(diamondRefLeafSecond, { targets: ALL_API_SURFACES });
  assert.equal(resNullSecond.ok, true);
  assert.equal(resRefLeafSecond.ok, true);
  if (resNullSecond.ok) {
    assert.ok(resNullSecond.artifactReport.schemas[0].metrics.cycles.length > 0);
    assert.equal(
      resNullSecond.artifactReport.schemas[0].metrics.cycles[0].bounded,
      true,
      'later { type: "null" } sibling still bounds cycle even after diamond sibling',
    );
  }
  if (resRefLeafSecond.ok) {
    assert.ok(resRefLeafSecond.artifactReport.schemas[0].metrics.cycles.length > 0);
    assert.equal(
      resRefLeafSecond.artifactReport.schemas[0].metrics.cycles[0].bounded,
      true,
      'later non-recursive $ref sibling gets its own step budget and bounds cycle',
    );
  }
});

test('Security: resolveLocalRef uses Object.hasOwn and never traverses Object.prototype', () => {
  const empty: JsonObject = {};
  assert.equal(resolveLocalRef(empty, '#/__proto__'), null);
  assert.equal(resolveLocalRef(empty, '#/constructor'), null);
  assert.equal(resolveLocalRef(empty, '#/toString'), null);
  assert.equal(resolveLocalRef(empty, '#/hasOwnProperty'), null);

  // Genuine own "__proto__" key from JSON.parse still resolves normally
  const withOwnProto = JSON.parse('{"__proto__":{"type":"string"}}') as JsonObject;
  const resolved = resolveLocalRef(withOwnProto, '#/__proto__');
  assert.ok(resolved !== null);
  assert.equal(resolved.pointer, '/__proto__');

  // Schema referencing #/__proto__ and listing "__proto__" in required scans cleanly
  const protoSchema: JsonObject = {
    type: 'object',
    additionalProperties: false,
    properties: {
      a: { anyOf: [{ $ref: '#/__proto__' }, { type: 'null' }] },
    },
    required: ['a', '__proto__'],
  };
  const outcome = scanParsedObject(protoSchema, { targets: ALL_API_SURFACES });
  assert.equal(outcome.ok, true);
});

test('UTF-8 byte cap: enforces exact 262,144-byte limit (including multibyte UTF-8) and scanParsedObject catches errors', () => {
  assert.equal(MAX_INPUT_BYTES, 262_144);
  assert.equal(MAX_INPUT_CHARS, MAX_INPUT_BYTES);

  // Exact 262,144 ASCII bytes succeeds
  const baseSchema = '{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string"}},"required":["id"]}';
  const exactAscii = baseSchema + ' '.repeat(MAX_INPUT_BYTES - baseSchema.length);
  assert.equal(new TextEncoder().encode(exactAscii).length, MAX_INPUT_BYTES);
  assert.equal(scanSchemaText(exactAscii).ok, true);

  // 262,145 ASCII bytes -> too-large
  assert.deepEqual(scanSchemaText(`${exactAscii} `), { ok: false, errorCode: 'too-large' });

  // Multibyte Persian (2 UTF-8 bytes per UTF-16 code unit): 140,000 chars = 280,000+ UTF-8 bytes (> 256 KB),
  // even though raw.length (~140,050) is well under 262,144 code units.
  const persianOver = JSON.stringify({
    type: 'object',
    description: 'آ'.repeat(140_000),
    properties: { id: { type: 'string' } },
  });
  assert.ok(persianOver.length < MAX_INPUT_BYTES, 'UTF-16 length is below 262,144');
  assert.ok(new TextEncoder().encode(persianOver).length > MAX_INPUT_BYTES, 'UTF-8 byte length exceeds 262,144');
  assert.deepEqual(scanSchemaText(persianOver), { ok: false, errorCode: 'too-large' });

  // Multibyte CJK (3 UTF-8 bytes per UTF-16 code unit): 90,000 chars = 270,000+ UTF-8 bytes (> 256 KB)
  const cjkOver = JSON.stringify({
    type: 'object',
    description: '中'.repeat(90_000),
    properties: { id: { type: 'string' } },
  });
  assert.ok(cjkOver.length < MAX_INPUT_BYTES);
  assert.ok(new TextEncoder().encode(cjkOver).length > MAX_INPUT_BYTES);
  assert.deepEqual(scanSchemaText(cjkOver), { ok: false, errorCode: 'too-large' });

  // Multibyte under 262,144 UTF-8 bytes succeeds
  const persianOk = JSON.stringify({
    type: 'object',
    additionalProperties: false,
    description: 'آ'.repeat(50_000),
    properties: { id: { type: 'string' } },
    required: ['id'],
  });
  assert.ok(new TextEncoder().encode(persianOk).length < MAX_INPUT_BYTES);
  assert.equal(scanSchemaText(persianOk).ok, true);

  // Defensive try/catch in scanParsedObject converts unexpected exceptions to a clean error outcome
  const hostile = {
    type: 'object',
    get properties() {
      throw new Error('synthetic getter failure');
    },
  };
  const hostileOutcome = scanParsedObject(hostile);
  assert.equal(hostileOutcome.ok, false);
  if (!hostileOutcome.ok) {
    assert.equal(hostileOutcome.errorCode, 'unrecognized-artifact');
    assert.equal(hostileOutcome.parseMessage, 'synthetic getter failure');
  }
});
