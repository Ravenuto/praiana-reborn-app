// Extensão de validade dos planos por férias/recesso do estúdio.
// Só entra quem chega no início do fechamento com plano válido, sem pausa e com créditos.
import { addDaysISO } from "@/lib/planDuration";
import { daysBetweenISO } from "@/lib/planPause";

export const extensionKey = (startISO, endISO) => `${startISO}_${endISO}`;

// Quantidade de dias fechados, contando início e fim (23/12 a 10/01 = 19).
export function closureDays(startISO, endISO) {
  if (!startISO || !endISO || endISO < startISO) return 0;
  return daysBetweenISO(startISO, endISO) + 1;
}

const field = (u, k) => (u?.data && u.data[k] !== undefined ? u.data[k] : u?.[k]);

export function vacationCandidates(users, startISO, endISO, getCredits) {
  const days = closureDays(startISO, endISO);
  if (!days) return [];
  const key = extensionKey(startISO, endISO);
  return (users || [])
    .map((u) => {
      const end = String(field(u, "plan_end_date") || "").slice(0, 10);
      const credits = Number(getCredits(u)) || 0;
      const applied = (field(u, "vacation_extensions") || []).includes(key);
      const eligible =
        u.is_active !== false &&
        field(u, "plan_paused") !== true &&
        !!end && end >= startISO &&
        credits >= 1;
      if (!eligible) return null;
      return { user: u, credits, currentEnd: end, newEnd: addDaysISO(end, days), applied };
    })
    .filter(Boolean)
    .sort((a, b) => (a.user.full_name || a.user.email || "").localeCompare(b.user.full_name || b.user.email || "", "pt-BR", { sensitivity: "base" }));
}
