import { describe, it, expect } from "vitest";
import { isPausedOn, isPlanPaused, isPauseScheduled } from "../src/lib/planPause.js";

const maiane = { data: { plan_paused: true, plan_paused_at: "2026-12-08", plan_pause_until: "2026-12-23" } };

describe("pausa agendada", () => {
  it("considera a pausa de 08/12 a 23/12 agendada, não ativa, em 02/12", () => {
    expect(isPlanPaused(maiane, "2026-12-02")).toBe(false);
    expect(isPauseScheduled(maiane, "2026-12-02")).toBe(true);
  });
  it("considera a pausa ativa somente a partir de 08/12", () => {
    expect(isPlanPaused(maiane, "2026-12-08")).toBe(true);
    expect(isPauseScheduled(maiane, "2026-12-08")).toBe(false);
  });
  it("não exibe pausa ativa ou agendada no retorno em 23/12", () => {
    expect(isPlanPaused(maiane, "2026-12-23")).toBe(false);
    expect(isPauseScheduled(maiane, "2026-12-23")).toBe(false);
  });
  it("não considera uma pausa desativada como agendada", () => {
    expect(isPauseScheduled({ ...maiane.data, plan_paused: false }, "2026-12-02")).toBe(false);
  });
  it("não bloqueia aulas antes do início da pausa", () => {
    expect(isPausedOn(maiane, "2026-12-01")).toBe(false);
  });
  it("bloqueia aulas dentro da pausa", () => {
    expect(isPausedOn(maiane, "2026-12-08")).toBe(true);
    expect(isPausedOn(maiane, "2026-12-22")).toBe(true);
  });
  it("libera no dia do retorno", () => {
    expect(isPausedOn(maiane, "2026-12-23")).toBe(false);
  });
});
