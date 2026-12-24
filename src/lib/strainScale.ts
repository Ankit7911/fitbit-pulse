// Exact conversion between Pulse's stored Effort (0–100%) and the 0.0–21.0 Strain scale.
// Pulse's engine (src/core/scoring/strain.ts) ALREADY computes Strain on a logarithmic 0–21 scale
// using Banister TRIMP: min(21, 5.05 * ln(1 + 0.09 * TRIMP)), and stores Effort = Strain * 100 / 21.
// So the exact inverse is simply: Strain_21 = Effort * 21 / 100 (matching toStrainScale).
import { strainScaleMax, maxStrain } from "@/core/scoring/strain";

/** Converts Pulse's stored Effort (0–100%) back to its true logarithmic 0.0–21.0 Strain value. */
export function toLogStrain(pctVal: number): number {
  if (!Number.isFinite(pctVal) || pctVal <= 0) return 0;
  return Math.max(0, Math.min(strainScaleMax, (pctVal * strainScaleMax) / maxStrain));
}

/** Formats a stored Effort percentage on the true 0.0–21.0 Strain scale to 1 decimal place. */
export const formatLogStrain = (pctVal: number): string => toLogStrain(pctVal).toFixed(1);

/** Rounds a stored Effort percentage on the true 0.0–21.0 Strain scale to 1 decimal place. */
export const roundLogStrain = (pctVal: number): number => Math.round(toLogStrain(pctVal) * 10) / 10;
