import { describe, it, expect } from "vitest";
import { closureDays, vacationCandidates, extensionKey } from "../src/lib/vacationExtension";

const credits = (u) => u.credits_remaining;
const base = { is_active: true, plan_end_date: "2026-12-28", credits_remaining: 2, data: {} };

describe("extensão por férias", () => {
  it("23/12 a 10/01 soma 19 dias", () => {
    expect(closureDays("2026-12-23", "2027-01-10")).toBe(19);
  });
  it("aluna com créditos e plano válido no dia 23 é estendida", () => {
    const [c] = vacationCandidates([{ ...base, id: "a" }], "2026-12-23", "2027-01-10", credits);
    expect(c.newEnd).toBe("2027-01-16");
  });
  it("sem créditos, vencida antes do dia 23 ou pausada não entra", () => {
    const list = vacationCandidates([
      { ...base, id: "zero", credits_remaining: 0 },
      { ...base, id: "vencida", plan_end_date: "2026-12-20" },
      { ...base, id: "pausada", data: { plan_paused: true } },
    ], "2026-12-23", "2027-01-10", credits);
    expect(list).toHaveLength(0);
  });
  it("marca quem já recebeu a extensão para não somar duas vezes", () => {
    const u = { ...base, id: "a", data: { vacation_extensions: [extensionKey("2026-12-23", "2027-01-10")] } };
    expect(vacationCandidates([u], "2026-12-23", "2027-01-10", credits)[0].applied).toBe(true);
  });
});
