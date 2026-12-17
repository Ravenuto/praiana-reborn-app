// Extensão de validade dos planos por férias/recesso do estúdio.
// Só entra quem chega no início do fechamento com plano válido, sem pausa naquele dia e com créditos.
import { addDaysISO } from "@/lib/planDuration";
import { daysBetweenISO, isPausedOn } from "@/lib/planPause";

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
        !isPausedOn(u, startISO) &&
        !!end && end >= startISO &&
        credits >= 1;
      if (!eligible) return null;
      return { user: u, credits, currentEnd: end, newEnd: addDaysISO(end, days), applied };
    })
    .filter(Boolean)
    .sort((a, b) => (a.user.full_name || a.user.email || "").localeCompare(b.user.full_name || b.user.email || "", "pt-BR", { sensitivity: "base" }));
}

const parseKey = (key) => {
  const [start, end] = String(key || "").split("_");
  return start && end ? { start, end } : null;
};

// Férias já aplicadas, agrupadas por período, com as alunas que receberam.
export function appliedExtensions(users) {
  const groups = {};
  for (const u of users || []) {
    for (const key of field(u, "vacation_extensions") || []) {
      const p = parseKey(key);
      if (!p) continue;
      groups[key] ||= { key, ...p, days: closureDays(p.start, p.end), users: [] };
      groups[key].users.push(u);
    }
  }
  return Object.values(groups).sort((a, b) => b.start.localeCompare(a.start));
}

// Alterar o fim (newEnd) soma/desconta só a diferença; newEnd vazio desfaz tudo.
export function editExtensionPatch(user, key, newEnd) {
  const p = parseKey(key);
  const oldDays = closureDays(p.start, p.end);
  const newDays = newEnd ? closureDays(p.start, newEnd) : 0;
  const end = String(field(user, "plan_end_date") || "").slice(0, 10);
  const list = (field(user, "vacation_extensions") || []).filter((k) => k !== key);
  if (newEnd) list.push(extensionKey(p.start, newEnd));
  return { plan_end_date: end ? addDaysISO(end, newDays - oldDays) : end, vacation_extensions: list };
}
