export type CsvCell = string | number | boolean | null | undefined

const FORMULA_PREFIX = /^[=+\-@\t\r]/

function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) {
    return ""
  }
  let text = String(value)
  // Guard against spreadsheet formula injection for string values.
  if (typeof value === "string" && FORMULA_PREFIX.test(text)) {
    text = `'${text}`
  }
  const needsQuotes =
    text.includes(",") || text.includes("\"") || text.includes("\n") || text.includes("\r")
  if (!needsQuotes) {
    return text
  }
  return `"${text.replace(/"/g, "\"\"")}"`
}

export function toCsv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(",")]
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","))
  }
  // UTF-8 BOM makes Excel open currency symbols and UTF-8 text cleanly.
  return `\uFEFF${lines.join("\r\n")}`
}
