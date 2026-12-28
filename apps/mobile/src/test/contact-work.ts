/* eslint-disable no-extend-native -- counting is the point; only test files import this. */
/**
 * Counts the costly steps behind a list of contacts (KD-97). On a phone each comparison and each
 * accent-stripping of a name goes through Android's own language code, so their number, unlike
 * milliseconds on a laptop, says how a list behaves with a large address book.
 */
export type ContactWork = {
  /** Names compared for sorting. */
  compares: number;
  /** Names stripped of accents for searching. */
  folds: number;
};

const work: ContactWork = { compares: 0, folds: 0 };

/** Starts counting, for the whole test file. Call at the top, before the app's modules run. */
export function countContactWork(): void {
  const { localeCompare, normalize } = String.prototype;
  String.prototype.localeCompare = function (this: string, ...args: [string]) {
    work.compares += 1;
    return localeCompare.apply(this, args);
  };
  String.prototype.normalize = function (this: string, ...args: [string?]) {
    work.folds += 1;
    return normalize.apply(this, args as []);
  };
  const Collator = Intl.Collator;
  const Counting = function (...args: ConstructorParameters<typeof Intl.Collator>) {
    const real = new Collator(...args);
    return {
      resolvedOptions: () => real.resolvedOptions(),
      compare: (a: string, b: string) => {
        work.compares += 1;
        return real.compare(a, b);
      },
    };
  };
  Intl.Collator = Object.assign(Counting, {
    supportedLocalesOf: Collator.supportedLocalesOf,
  }) as unknown as typeof Intl.Collator;
}

export function resetContactWork(): void {
  work.compares = 0;
  work.folds = 0;
}

export function contactWork(): ContactWork {
  return { ...work };
}
