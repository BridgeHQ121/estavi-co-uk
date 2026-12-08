import type { JsonObject, JsonValue } from './types.ts';

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function escapePointerToken(token: string): string {
  return token.replaceAll('~', '~0').replaceAll('/', '~1');
}

export function unescapePointerToken(token: string): string {
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

export function joinPointer(
  base: string,
  ...tokens: readonly (string | number)[]
): string {
  let result = base === '/' ? '' : base;
  for (const token of tokens) {
    const segment = escapePointerToken(String(token));
    result = `${result}/${segment}`;
  }
  return result === '' ? '/' : result;
}

export interface ResolvedRef {
  readonly target: JsonObject;
  readonly pointer: string;
}

export function resolveLocalRef(root: JsonObject, ref: string): ResolvedRef | null {
  if (ref === '#') {
    return { target: root, pointer: '/' };
  }
  if (!ref.startsWith('#/')) {
    return null;
  }

  const rawTokens = ref.slice(2).split('/');
  let current: JsonValue = root;
  const resolvedTokens: string[] = [];

  for (const rawToken of rawTokens) {
    const decoded = unescapePointerToken(decodeURIComponentSafe(rawToken));
    resolvedTokens.push(decoded);

    if (isJsonObject(current)) {
      if (!Object.hasOwn(current, decoded)) {
        return null;
      }
      const next: JsonValue | undefined = current[decoded];
      if (next === undefined) {
        return null;
      }
      current = next;
    } else if (Array.isArray(current)) {
      const idx = Number(decoded);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return null;
      }
      const next: JsonValue | undefined = current[idx];
      if (next === undefined) {
        return null;
      }
      current = next;
    } else {
      return null;
    }
  }

  if (!isJsonObject(current)) {
    return null;
  }

  return {
    target: current,
    pointer: joinPointer('', ...resolvedTokens),
  };
}

function decodeURIComponentSafe(token: string): string {
  try {
    return decodeURIComponent(token);
  } catch {
    return token;
  }
}

export function containsNonAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x7f) {
      return true;
    }
  }
  return false;
}

const DEFAULT_PREVIEW_MAX_CHARS = 240;
const DEFAULT_PREVIEW_MAX_DEPTH = 6;

/**
 * Bounded JSON preview serializer for diagnostic `detail` strings.
 * Matches `JSON.stringify(value)` verbatim for normal small values while guaranteeing
 * O(1) time and memory on deeply nested or multi-kilobyte subtrees (e.g. nested
 * `additionalProperties`, `contains`, or `default` values).
 */
export function formatJsonPreview(
  value: unknown,
  maxLength = DEFAULT_PREVIEW_MAX_CHARS,
): string {
  let out = '';
  let truncated = false;
  const active = new Set<object>();

  const safeSlice = (text: string, limit: number): string => {
    if (text.length <= limit) return text;
    const last = text.charCodeAt(limit - 1);
    return last >= 0xd800 && last <= 0xdbff ? text.slice(0, limit - 1) : text.slice(0, limit);
  };

  const append = (chunk: string): boolean => {
    if (out.length + chunk.length > maxLength) {
      out += safeSlice(chunk, Math.max(0, maxLength - out.length));
      truncated = true;
      return false;
    }
    out += chunk;
    return true;
  };

  const write = (val: unknown, depth: number): boolean => {
    if (truncated) return false;
    if (val === null) return append('null');
    if (typeof val === 'boolean') return append(val ? 'true' : 'false');
    if (typeof val === 'number') {
      return append(Number.isFinite(val) ? (Object.is(val, -0) ? '0' : String(val)) : 'null');
    }
    if (typeof val === 'string') {
      // Slice before JSON.stringify so huge strings never allocate large escaped copies.
      if (val.length > maxLength) {
        append(JSON.stringify(safeSlice(val, maxLength)));
        truncated = true;
        return false;
      }
      return append(JSON.stringify(val));
    }
    if (typeof val !== 'object') {
      return append('null');
    }
    if (depth >= DEFAULT_PREVIEW_MAX_DEPTH || active.has(val)) {
      append(Array.isArray(val) ? '[…]' : '{…}');
      truncated = true;
      return false;
    }

    active.add(val);
    try {
      if (Array.isArray(val)) {
        if (!append('[')) return false;
        for (let i = 0; i < val.length; i += 1) {
          if (i > 0 && !append(',')) return false;
          const item = val[i];
          if (!write(item === undefined || typeof item === 'function' || typeof item === 'symbol' ? null : item, depth + 1)) {
            return false;
          }
        }
        return append(']');
      }

      if (!append('{')) return false;
      let first = true;
      for (const [key, propVal] of Object.entries(val as Record<string, unknown>)) {
        if (propVal === undefined || typeof propVal === 'function' || typeof propVal === 'symbol') {
          continue;
        }
        if (!first && !append(',')) return false;
        first = false;
        const encodedKey = key.length > maxLength ? JSON.stringify(safeSlice(key, maxLength)) : JSON.stringify(key);
        if (!append(`${encodedKey}:`)) return false;
        if (!write(propVal, depth + 1)) return false;
      }
      return append('}');
    } finally {
      active.delete(val);
    }
  };

  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return 'undefined';
  }
  write(value, 0);
  return truncated ? (out.endsWith('…') ? out : `${out}…`) : out;
}
