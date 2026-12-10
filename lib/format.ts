const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

// 217843 -> "$2,178.43"
export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}

// "210.00", "EUR" -> "210.00 EUR"; null -> "—"
export function formatAmount(amount: string | null, currency: string | null): string {
  if (amount === null) return "—";
  return `${Number(amount).toFixed(2)}${currency ? ` ${currency}` : ""}`;
}

export function amountToCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}