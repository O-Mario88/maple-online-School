/** Runs of digits and runs of anything else, so "page-10" comes after "page-2". */
const parts = (name: string) => name.toLowerCase().match(/\d+|\D+/g) ?? [];
const isNumber = (part: string) => /^\d/.test(part);

function compareParts(a: string, b: string): number {
  if (isNumber(a) && isNumber(b)) return Number(a) - Number(b);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareNames(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)];
  const shared = Math.min(left.length, right.length);
  for (let i = 0; i < shared; i++) {
    const order = compareParts(left[i], right[i]);
    if (order !== 0) return order;
  }
  return left.length - right.length;
}

/**
 * Files chosen together, in the order of their names with numbers read as numbers. A phone hands several files back in
 * no set order, which would muddle the pages of a learner's written work.
 */
export function byName<T extends { readonly name: string }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => compareNames(a.name, b.name));
}
