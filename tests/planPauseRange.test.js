import { describe, it, expect } from "vitest";
import { isPausedOn } from "../src/lib/planPause.js";

const maiane = { data: { plan_paused: true, plan_paused_at: "2026-12-08", plan_pause_until: "2026-12-23" } };

describe("pausa agendada", () => {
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
