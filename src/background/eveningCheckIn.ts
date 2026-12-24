// Helper for the Smart Evening Check-in notification message.
// Correlates today's Recovery, Strain vs. target, and Energy Bank.
export type EveningCheckInInput = {
  recovery: number | null;
  strainPct: number | null;
  targetLowPct: number | null;
  energyBank: number | null;
};

export type EveningCheckInMessage = {
  title: string;
  body: string;
  href: string;
};

export function buildEveningCheckInMessage(input: EveningCheckInInput): EveningCheckInMessage | null {
  const { recovery, strainPct, targetLowPct, energyBank } = input;
  if (recovery === null && strainPct === null) return null;

  const goodRecovery = recovery !== null && recovery >= 67;
  const lowRecovery = recovery !== null && recovery < 45;
  const lowStrain = strainPct !== null && (targetLowPct !== null ? strainPct < targetLowPct * 0.7 : strainPct < 35);
  const highEnergy = energyBank !== null && energyBank >= 45;

  if (goodRecovery && lowStrain) {
    return {
      title: "Plenty in the tank",
      body: highEnergy
        ? "Your strain is still low and your Energy Bank is high — a brisk walk would be a great way to wrap up today."
        : "Your recovery is solid and your strain is still low — a brisk walk could be helpful before the day ends.",
      href: "/strain",
    };
  }

  if (lowRecovery && !lowStrain) {
    return {
      title: "Time to wind down",
      body: "You've done enough for today on lower recovery. Take it easy and get ready for rest.",
      href: "/sleep",
    };
  }

  if (lowRecovery) {
    return {
      title: "Easy evening ahead",
      body: "Recovery was lower today — relax, hydrate, and aim for a calm wind-down tonight.",
      href: "/recovery",
    };
  }

  return {
    title: "Nice balance today",
    body: "You're right on track with your effort today. Relax and wind down when you're ready.",
    href: "/",
  };
}
