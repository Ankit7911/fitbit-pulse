// Shared logarithmic Strain scale (0.0–21.0), modeled after a Borg-style cardiovascular load curve.
// Maps Pulse's internal 0–100%+ strain percent smoothly onto 0.0–21.0:
//   0% -> 0.0, 10% -> 4.9, 30% -> 10.3, 50% -> 13.5, 75% -> 16.3, 100% -> 18.4, 140%+ -> 21.0.
const LOG_K = 8.0;
const LOG_DENOM = Math.log1p(LOG_K * 1.4);

/** Converts Pulse's internal strain percentage to the logarithmic 0.0–21.0 scale. */
export function toLogStrain(pctVal: number): number {
  if (!Number.isFinite(pctVal) || pctVal <= 0) return 0;
  const scaled = (21 * Math.log1p(LOG_K * (pctVal / 100))) / LOG_DENOM;
  return Math.max(0, Math.min(21, scaled));
}

/** Formats a strain percentage on the logarithmic 0.0–21.0 scale to 1 decimal place. */
export const formatLogStrain = (pctVal: number): string => toLogStrain(pctVal).toFixed(1);

/** Rounds a strain percentage on the logarithmic 0.0–21.0 scale to 1 decimal place. */
export const roundLogStrain = (pctVal: number): number => Math.round(toLogStrain(pctVal) * 10) / 10;
