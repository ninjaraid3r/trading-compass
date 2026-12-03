export type PremiumThresholds = { rich: number; cheap: number };

export const DEFAULT_PREMIUM_THRESHOLDS: PremiumThresholds = { rich: 1.2, cheap: 0.9 };

export type PremiumLabel = "Rich: premium selling favored" | "Fair" | "Cheap: avoid selling";

/** Annualized close-to-close realized volatility. `closes` are oldest first. */
export function closeToCloseVol(closes: number[], window: number): number | null {
  if (window < 2 || closes.length < window + 1) return null;
  const slice = closes.slice(-(window + 1));
  const returns: number[] = [];
  for (let index = 1; index < slice.length; index++) {
    const previous = slice[index - 1]!;
    const next = slice[index]!;
    if (!(previous > 0) || !(next > 0)) return null;
    returns.push(Math.log(next / previous));
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252);
}

/** Annualized Parkinson high-low volatility. */
export function parkinsonVol(bars: { high: number; low: number }[], window: number): number | null {
  if (window < 2 || bars.length < window) return null;
  const slice = bars.slice(-window);
  let total = 0;
  for (const bar of slice) {
    if (!(bar.high > 0) || !(bar.low > 0) || bar.high < bar.low) return null;
    total += Math.log(bar.high / bar.low) ** 2;
  }
  return Math.sqrt(total / (slice.length * 4 * Math.LN2)) * Math.sqrt(252);
}

export function variancePremium(iv: number | null, realized: number | null, thresholds: PremiumThresholds = DEFAULT_PREMIUM_THRESHOLDS): {
  ratio: number | null;
  label: PremiumLabel | null;
} {
  if (iv == null || realized == null || !(iv > 0) || !(realized > 0)) return { ratio: null, label: null };
  const ratio = iv / realized;
  const label: PremiumLabel = ratio >= thresholds.rich ? "Rich: premium selling favored" : ratio <= thresholds.cheap ? "Cheap: avoid selling" : "Fair";
  return { ratio, label };
}

export function termStructure(front: number | null, back: number | null): "contango" | "backwardation" | null {
  if (front == null || back == null || !(back > 0)) return null;
  return front / back >= 1 ? "backwardation" : "contango";
}

/** VIX9D above VIX means the front of the curve is stressed. */
export function nearTermStress(vix9d: number | null, vix: number | null): "stressed" | "calm" | null {
  if (vix9d == null || vix == null || !(vix > 0)) return null;
  return vix9d > vix ? "stressed" : "calm";
}
