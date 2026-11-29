/**
 * Fractional indexing for drag-and-drop order within a column.
 *
 * Keys are strings over a base-62 alphabet in ASCII order, so plain string
 * comparison (JS `<` and Firestore ordering) sorts them. A key is a
 * variable-length "integer part" (head letter a-z / A-Z encodes its length)
 * followed by an optional fraction that never ends in "0". Appending or
 * prepending bumps the integer part, so keys stay short (4 characters or fewer for
 * the first ~240,000 appends); inserting between two neighbours extends the
 * fraction.
 *
 * Port of the algorithm by Evan Wallace (Figma) as implemented in the MIT
 * `fractional-indexing` package by rocicorp.
 */

export const ORDER_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ZERO = '0';
const LAST = 'z';
const SMALLEST_INTEGER = `A${ZERO.repeat(26)}`;

function integerLength(head: string): number {
  if (head >= 'a' && head <= 'z') return head.charCodeAt(0) - 97 + 2;
  if (head >= 'A' && head <= 'Z') return 90 - head.charCodeAt(0) + 2;
  throw new Error(`Invalid order key head: ${head}`);
}

function integerPart(key: string): string {
  const len = integerLength(key.charAt(0));
  if (len > key.length) throw new Error(`Invalid order key: ${key}`);
  return key.slice(0, len);
}

function assertKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0)
    throw new Error(`Invalid order key: ${JSON.stringify(key)}`);
  for (const ch of key)
    if (!ORDER_DIGITS.includes(ch)) throw new Error(`Invalid order key: ${key}`);
  if (key === SMALLEST_INTEGER) throw new Error(`Invalid order key: ${key}`);
  const int = integerPart(key);
  if (key.length > int.length && key.endsWith(ZERO)) throw new Error(`Invalid order key: ${key}`);
}

/** True if `key` is a valid order key. */
export function isValidOrderKey(key: string): boolean {
  try {
    assertKey(key);
    return true;
  } catch {
    return false;
  }
}

function digitAt(s: string, i: number): number {
  return ORDER_DIGITS.indexOf(s.charAt(i));
}

/** Fraction strictly between `a` and `b` (b null = open end). Neither ends in "0". */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a.charAt(n) || ZERO) === b.charAt(n)) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const digitA = a ? digitAt(a, 0) : 0;
  const digitB = b !== null ? digitAt(b, 0) : ORDER_DIGITS.length;
  if (digitB - digitA > 1) return ORDER_DIGITS.charAt(Math.round((digitA + digitB) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return ORDER_DIGITS.charAt(digitA) + midpoint(a.slice(1), null);
}

function incrementInteger(x: string): string | null {
  const head = x.charAt(0);
  const digs = x.slice(1).split('');
  let carry = true;
  for (let i = digs.length - 1; carry && i >= 0; i--) {
    const d = digitAt(digs[i] as string, 0) + 1;
    if (d === ORDER_DIGITS.length) digs[i] = ZERO;
    else {
      digs[i] = ORDER_DIGITS.charAt(d);
      carry = false;
    }
  }
  if (!carry) return head + digs.join('');
  if (head === 'Z') return `a${ZERO}`;
  if (head === 'z') return null;
  const h = String.fromCharCode(head.charCodeAt(0) + 1);
  if (h > 'a') digs.push(ZERO);
  else digs.pop();
  return h + digs.join('');
}

function decrementInteger(x: string): string | null {
  const head = x.charAt(0);
  const digs = x.slice(1).split('');
  let borrow = true;
  for (let i = digs.length - 1; borrow && i >= 0; i--) {
    const d = digitAt(digs[i] as string, 0) - 1;
    if (d === -1) digs[i] = LAST;
    else {
      digs[i] = ORDER_DIGITS.charAt(d);
      borrow = false;
    }
  }
  if (!borrow) return head + digs.join('');
  if (head === 'a') return `Z${LAST}`;
  if (head === 'A') return null;
  const h = String.fromCharCode(head.charCodeAt(0) - 1);
  if (h < 'Z') digs.push(LAST);
  else digs.pop();
  return h + digs.join('');
}

/**
 * A key that sorts strictly between `before` and `after`. Pass null for an
 * open end: `keyBetween(null, null)` is the first key of an empty column,
 * `keyBetween(last, null)` appends, `keyBetween(null, first)` prepends.
 */
export function keyBetween(before: string | null, after: string | null): string {
  if (before !== null) assertKey(before);
  if (after !== null) assertKey(after);
  if (before !== null && after !== null && before >= after) {
    throw new Error(`Order keys out of order: ${before} >= ${after}`);
  }
  if (before === null) {
    if (after === null) return `a${ZERO}`;
    const ib = integerPart(after);
    const fb = after.slice(ib.length);
    if (ib === SMALLEST_INTEGER) return ib + midpoint('', fb);
    if (ib < after) return ib;
    const dec = decrementInteger(ib);
    /* c8 ignore next */
    if (dec === null) throw new Error('Cannot prepend any further');
    return dec;
  }
  const ia = integerPart(before);
  const fa = before.slice(ia.length);
  if (after === null) {
    const inc = incrementInteger(ia);
    return inc === null ? ia + midpoint(fa, null) : inc;
  }
  const ib = integerPart(after);
  const fb = after.slice(ib.length);
  if (ia === ib) return ia + midpoint(fa, fb);
  const inc = incrementInteger(ia);
  /* c8 ignore next */
  if (inc === null) throw new Error('Cannot insert here');
  return inc < after ? inc : ia + midpoint(fa, null);
}

/** `count` increasing keys between `before` and `after` (e.g. for a bulk move). */
export function keysBetween(before: string | null, after: string | null, count: number): string[] {
  if (!Number.isInteger(count) || count < 0) throw new Error(`Invalid count: ${count}`);
  const keys: string[] = [];
  let prev = before;
  for (let i = 0; i < count; i++) {
    prev = keyBetween(prev, after);
    keys.push(prev);
  }
  return keys;
}
