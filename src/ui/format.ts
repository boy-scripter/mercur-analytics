export function formatCurrency(amount: number, currencyCode: string): string {
  const code = (currencyCode || "usd").toUpperCase()
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${code} ${amount.toFixed(2)}`
  }
}

export function formatCompactCurrency(amount: number, currencyCode: string): string {
  const code = (currencyCode || "usd").toUpperCase()
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(amount)
  } catch {
    return `${code} ${amount.toFixed(0)}`
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined).format(value)
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`
}
