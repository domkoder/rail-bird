export type StatusTone = "positive" | "warning" | "negative" | "neutral";

export function tokenColorForTone(tone: StatusTone): "green" | "orange" | "red" | "gray" {
  if (tone === "positive") return "green";
  if (tone === "warning") return "orange";
  if (tone === "negative") return "red";
  return "gray";
}

export function formatUsdAmount(amount: number, symbol: string): string {
  return `$${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${symbol}`;
}
