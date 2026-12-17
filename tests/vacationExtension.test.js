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
  it("soma as férias à validade já estendida pela pausa futura de Eliane", () => {
    const u = { ...base, id: "eliane", plan_end_date: "2027-04-19", data: {
      plan_paused: true, plan_paused_at: "2027-01-11", plan_pause_until: "2027-01-25", plan_pause_credited_days: 14,
    } };
    const list = vacationCandidates([u], "2026-12-24", "2027-01-10", credits);
    expect(list).toHaveLength(1);
    expect(list[0].newEnd).toBe("2027-05-07");
    expect(u.data.plan_pause_credited_days).toBe(14);
  });
  it("inclui pausa encerrada antes das férias, inclusive retorno no primeiro dia", () => {
    const u = { ...base, data: { plan_paused: true, plan_paused_at: "2026-12-08", plan_pause_until: "2026-12-24" } };
    expect(vacationCandidates([u], "2026-12-24", "2027-01-10", credits)).toHaveLength(1);
  });
  it("exclui pausa em vigor no primeiro dia, inclusive quando começa nesse dia", () => {
    const users = ["2026-12-08", "2026-12-24"].map((start) => ({
      ...base, data: { plan_paused: true, plan_paused_at: start, plan_pause_until: "2027-01-25" },
    }));
    expect(vacationCandidates(users, "2026-12-24", "2027-01-10", credits)).toHaveLength(0);
  });
});

import { appliedExtensions, editExtensionPatch } from "../src/lib/vacationExtension";
describe("editar férias aplicadas", () => {
  const key = extensionKey("2026-12-23", "2027-01-10");
  const u = { ...base, id: "a", plan_end_date: "2027-01-16", data: { vacation_extensions: [key] } };
  it("agrupa quem recebeu", () => {
    const [g] = appliedExtensions([u, { ...base, id: "b" }]);
    expect(g.days).toBe(19);
    expect(g.users.map((x) => x.id)).toEqual(["a"]);
  });
  it("estender até 15/01 soma só 5 dias", () => {
    const p = editExtensionPatch(u, key, "2027-01-15");
    expect(p.plan_end_date).toBe("2027-01-21");
    expect(p.vacation_extensions).toEqual([extensionKey("2026-12-23", "2027-01-15")]);
  });
  it("voltar dia 05/01 desconta 5 dias", () => {
    expect(editExtensionPatch(u, key, "2027-01-05").plan_end_date).toBe("2027-01-11");
  });
  it("desfazer devolve a data original", () => {
    const p = editExtensionPatch(u, key, null);
    expect(p.plan_end_date).toBe("2026-12-28");
    expect(p.vacation_extensions).toEqual([]);
  });
});
