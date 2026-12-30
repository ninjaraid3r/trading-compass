/** Pearson correlation of two equal-length return series. */
export function pearson(left: number[], right: number[]): number | null {
  const n = Math.min(left.length, right.length);
  if (n < 3) return null;
  const a = left.slice(-n);
  const b = right.slice(-n);
  const meanA = a.reduce((sum, value) => sum + value, 0) / n;
  const meanB = b.reduce((sum, value) => sum + value, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i]! - meanA;
    const db = b[i]! - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  if (denA === 0 || denB === 0) return null;
  return num / Math.sqrt(denA * denB);
}

export function dailyReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1]!;
    const next = closes[i]!;
    if (prev === 0) continue;
    out.push((next - prev) / prev);
  }
  return out;
}
