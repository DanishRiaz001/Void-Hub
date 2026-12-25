export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date);
}

export function addDays(date: string, days: number): string {
  if (!isRealDate(date)) throw new RangeError(`"${date}" is not a real date`);
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

export function isQuoteOpen(validUntil: string, today: string): boolean {
  return isRealDate(validUntil) && isRealDate(today) && today <= validUntil;
}

export type QuoteDates = { today: string; validUntil: string; deliveryDate: string; leadTimeDays?: number | null };

export function quoteDateProblems({ today, validUntil, deliveryDate, leadTimeDays }: QuoteDates): string[] {
  if (!isRealDate(today)) throw new RangeError(`"${today}" is not a real date`);
  const problems: string[] = [];
  if (!isRealDate(validUntil)) problems.push("Choose the last day this quote is valid.");
  else if (validUntil < today) problems.push("The last valid day is in the past.");

  const earliest = addDays(today, Math.max(leadTimeDays ?? 0, 1));
  if (!isRealDate(deliveryDate)) problems.push("Choose a delivery date.");
  else if (deliveryDate <= today) problems.push("The delivery date must be after today.");
  else if (deliveryDate < earliest) {
    problems.push(`Making this product takes ${leadTimeDays} days, so delivery cannot be before ${earliest}.`);
  }
  return problems;
}
