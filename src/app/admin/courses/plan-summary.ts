import { formatINR, titleCase } from "@/lib/format";

// "Instalments × 3" or "Advance ₹5,000 + 2 more".
export function planSummary(plan: { type: string; instalmentCount: number; advanceAmount: number }) {
  if (plan.type === "advance") return `Advance ${formatINR(plan.advanceAmount)} + ${plan.instalmentCount - 1} more`;
  return `${titleCase(plan.type)}${plan.instalmentCount > 1 ? ` × ${plan.instalmentCount}` : ""}`;
}
