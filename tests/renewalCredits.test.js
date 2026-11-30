import { describe, it, expect } from "vitest";
import { defaultRenewalCredits, validRenewalCredits } from "../src/lib/renewalCredits.js";

describe("créditos na renovação", () => {
  it("inicia com os 4 créditos do plano adquirido", () => {
    expect(defaultRenewalCredits({ key: "4_aulas", credits: 4 })).toBe(4);
  });
  it("permite liberar 6 créditos promocionais no plano de 4 aulas", () => {
    expect(validRenewalCredits(defaultRenewalCredits({ key: "4_aulas", credits: 4 }) + 2)).toBe(true);
  });
  it("mantém 2 aulas avulsas como 2 créditos", () => {
    expect(defaultRenewalCredits({ key: "avulsa", credits: 1 }, 2)).toBe(2);
  });
  it("não permite saldo negativo ou fracionário", () => {
    expect(validRenewalCredits(-1)).toBe(false);
    expect(validRenewalCredits(1.5)).toBe(false);
  });
});