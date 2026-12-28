import type { FoodItem } from "@/queries/nutrition";

export type MicroKey = "vitC" | "vitD" | "iron" | "calcium" | "potassium" | "magnesium";

export type MicroNutrient = {
  key: MicroKey;
  label: string;
  unit: string;
  target: number;
  value: number;
  pct: number;
};

type Profile = Record<MicroKey, number>;

const ZERO: Profile = { vitC: 0, vitD: 0, iron: 0, calcium: 0, potassium: 0, magnesium: 0 };

const META: { key: MicroKey; label: string; unit: string; target: number }[] = [
  { key: "vitC", label: "Vitamin C", unit: "mg", target: 90 },
  { key: "vitD", label: "Vitamin D", unit: "mcg", target: 15 },
  { key: "iron", label: "Iron", unit: "mg", target: 14 },
  { key: "calcium", label: "Calcium", unit: "mg", target: 1000 },
  { key: "potassium", label: "Potassium", unit: "mg", target: 3400 },
  { key: "magnesium", label: "Magnesium", unit: "mg", target: 400 },
];

const RULES: { re: RegExp; add: Partial<Profile> }[] = [
  { re: /\b(orange|lemon|lime|citrus|amla|guava|kiwi|strawberry|berry|berries|bell pepper|capsicum|broccoli|tomato|spinach|palak|coriander|mango|papaya)\b/i, add: { vitC: 35, potassium: 220 } },
  { re: /\b(egg|eggs|omelette|bhurji|salmon|fish|tuna|mackerel|sardine|mushroom|milk|curd|dahi|yogurt|paneer|cheese|fortified)\b/i, add: { vitD: 3.2, calcium: 180 } },
  { re: /\b(milk|curd|dahi|yogurt|lassi|chaas|buttermilk|paneer|cheese|tofu|ragi|sesame|til|chia|almond|almonds)\b/i, add: { calcium: 210, magnesium: 35 } },
  { re: /\b(dal|lentil|rajma|chana|chickpea|chole|moong|masoor|toor|palak|spinach|chicken|mutton|meat|beef|lamb|poha|oats|dates|jaggery|gur)\b/i, add: { iron: 3.2, magnesium: 48, potassium: 260 } },
  { re: /\b(banana|potato|aloo|sweet potato|avocado|coconut|rajma|dal|spinach|tomato|curd|orange)\b/i, add: { potassium: 380 } },
  { re: /\b(almond|almonds|peanut|peanuts|walnut|cashew|seed|seeds|oats|roti|chapati|paratha|wheat|ragi|brown rice|dark chocolate|banana|spinach|avocado)\b/i, add: { magnesium: 65 } },
  { re: /\b(salad|veg|vegetable|sabzi|curry|bhaji|greens|beans|peas|matar|carrot|gajar|beet|cauliflower|gobi)\b/i, add: { vitC: 18, potassium: 210, magnesium: 28, iron: 1.4 } },
];

export function estimateMicronutrients(foods: FoodItem[]): MicroNutrient[] {
  const counted = foods.filter((f) => !f.duplicateOf);
  const totals: Profile = { ...ZERO };

  for (const f of counted) {
    const scale = Math.max(0.4, Math.min(2.2, (f.kcal || 250) / 300));
    let matched = false;
    for (const rule of RULES) {
      if (rule.re.test(f.title)) {
        matched = true;
        for (const k of Object.keys(rule.add) as MicroKey[]) {
          totals[k] += (rule.add[k] ?? 0) * scale;
        }
      }
    }
    // Baseline macro-proportional contribution from whole/mixed meals
    const p = f.protein ?? 0;
    const fib = f.fiber ?? 0;
    totals.potassium += (f.kcal * 0.45) + p * 8 + fib * 25;
    totals.magnesium += (f.kcal * 0.05) + fib * 6;
    totals.iron += p * 0.08 + fib * 0.25;
    totals.calcium += p * 2.2 + (matched ? 0 : f.kcal * 0.08);
    if (!matched && fib > 1) {
      totals.vitC += fib * 2.5;
    }
  }

  return META.map((m) => {
    const raw = totals[m.key];
    const value = m.key === "vitD" || m.key === "iron" ? Math.round(raw * 10) / 10 : Math.round(raw);
    const pct = Math.min(100, Math.round((value / m.target) * 100));
    return { ...m, value, pct };
  });
}
