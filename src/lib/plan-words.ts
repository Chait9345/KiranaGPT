import type { Plan, PlanLine } from "./buying-plan.ts";
import type { Translate } from "./i18n/dictionary.ts";
import { rupees } from "./money.ts";
import { quantityText } from "./quantity.ts";

const perDay = (line: PlanLine) => quantityText(Math.max(0.1, Math.round(((line.expected ?? 0) / line.days) * 10) / 10), line.unit);

/** Why this much, from the line's own numbers. The same words on the screen and in the assistant. */
export function planReason(line: PlanLine, t: Translate): string {
  const values = { n: perDay(line), days: line.usableDays, left: quantityText(line.stock, line.unit) };
  return [
    t(line.basis === "level" ? "plan.why.level" : line.basis === "owner" ? "plan.why.owner" : line.mode === "limited" ? "plan.why.few" : "plan.why.sales", values),
    line.inbound > 0 && t("plan.why.inbound", { n: quantityText(line.inbound, line.unit) }),
    line.urgent && t("plan.why.urgent"), line.essential && t("plan.why.essential"), line.loss && t("plan.why.loss"),
    line.quantity < line.wanted && t("plan.why.less", { n: quantityText(line.wanted, line.unit) }),
  ].filter(Boolean).join(" ");
}

export const paise = (n: number) => rupees(n / 100);

/** The list to send or copy. */
export const planText = (plan: Plan, t: Translate) =>
  [t("plan.title"), ...plan.lines.map((l) => `• ${l.name}: ${quantityText(l.quantity, l.unit)} (${paise(l.paise)})`), `${t("plan.spend")}: ${paise(plan.spent)}`].join("\n");
