/** Firestore cannot store undefined; audit values use null instead. */
export function toStorable(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(toStorable);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = toStorable(v);
    return out;
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

interface Equatable {
  isEqual(other: unknown): boolean;
}

function isEquatable(value: unknown): value is Equatable {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Partial<Equatable>).isEqual === 'function'
  );
}

/**
 * Deep equality for Firestore values. undefined and null are equal (a missing
 * field and a null field mean the same thing to the audit trail). Timestamps,
 * GeoPoints and DocumentReferences compare with their own isEqual.
 */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === undefined) a = null;
  if (b === undefined) b = null;
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return Number.isNaN(a) && Number.isNaN(b);
  if (isEquatable(a)) return isEquatable(b) && a.constructor === b.constructor && a.isEqual(b);
  if (isEquatable(b)) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => valuesEqual(v, b[i]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (!valuesEqual(a[k], b[k])) return false;
  return true;
}
