// Order is a short text key per row, so moving a card writes one row and never renumbers the list.
const D = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const at = (c: string) => D.indexOf(c);

/** A key that sorts after `a` and before `b`. null means the open end. Keys never end in "0". */
export function between(a: string | null, b: string | null): string {
  if (b === null) return after(a ?? "");
  if (a !== null && a >= b) throw new RangeError(`no key fits between ${a} and ${b}`);
  return middle(a ?? "", b);
}

function after(a: string, first = "V"): string {
  if (a === "") return first;
  const d = at(a[0]);
  return d < 61 ? D[d + 1] : D[61] + after(a.slice(1), "1");
}

function middle(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while (n < b.length && (a[n] ?? "0") === b[n]) n++;
    if (n > 0) return b.slice(0, n) + middle(a.slice(n), b.slice(n));
  }
  const lo = a ? at(a[0]) : 0, hi = b !== null ? at(b[0]) : 62;
  if (hi - lo > 1) return D[Math.round((lo + hi) / 2)];
  if (b !== null && b.length > 1) return b[0];
  return D[lo] + middle(a.slice(1), null);
}

/** `n` fresh keys in order, for a whole list at once. */
export function spread(n: number): string[] {
  const out: string[] = []; let k: string | null = null;
  for (let i = 0; i < n; i++) out.push((k = between(k, null)));
  return out;
}
