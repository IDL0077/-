export function money(n: number) {
  return Number(n).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

export function pctDelta(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return null;
  const v = n * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}
