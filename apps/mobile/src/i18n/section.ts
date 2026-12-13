/**
 * A live view of part of a catalogue, for module-level aliases:
 *
 *   const S = section(() => IES.p13); // not `const S = IES.p13`, which keeps the first language
 *
 * Every read goes through `get`, so it returns the active language's text.
 */
export function section<T extends object>(get: () => T): T {
  return new Proxy({} as T, {
    get: (_t, key) => Reflect.get(get(), key),
    has: (_t, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_t, key) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}
