export function defaultRenewalCredits(plan, quantity = 1) {
  const count = /avuls/i.test(`${plan?.key || ""} ${plan?.label || ""}`)
    ? Math.max(1, Math.min(50, Math.trunc(Number(quantity) || 1))) : 1;
  return Math.max(0, Math.trunc(Number(plan?.credits) || 0)) * count;
}

export function validRenewalCredits(value) {
  return Number.isSafeInteger(value) && value >= 0;
}