export function toCents(amount: string | number): number {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(amount).trim());
  if (!match) throw new RangeError(`"${amount}" is not a price. Write it like 12 or 12.50.`);
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function checkCents(cents: number): void {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError("Money must be a whole number of cents, 0 or more");
}

export function centsToDecimal(cents: number): string {
  checkCents(cents);
  const digits = String(cents).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function formatMoney(cents: number, currency: string): string {
  const [whole, part] = centsToDecimal(cents).split(".");
  return `${currency} ${whole.replace(/\B(?=(\d{3})+$)/g, ",")}.${part}`;
}

export function isQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity > 0;
}

export function totalCents(unitCents: number, quantity: number): number {
  checkCents(unitCents);
  if (!isQuantity(quantity)) throw new RangeError("The quantity must be a whole number, 1 or more");
  const total = unitCents * quantity;
  if (!Number.isSafeInteger(total)) throw new RangeError("This total is too large to work out exactly");
  return total;
}
