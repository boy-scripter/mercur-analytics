import type { AnalyticsGranularity, DateRangePreset } from "./api-types"

const MS_PER_DAY = 24 * 60 * 60 * 1000

const PRESET_DAYS: Readonly<Record<Exclude<DateRangePreset, "custom">, number>> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
}

export interface ResolvedDateRange {
  readonly preset: DateRangePreset
  readonly from: Date
  readonly to: Date
  readonly fromIso: string
  readonly toIso: string
  readonly granularity: AnalyticsGranularity
}

function parseIsoDate(value: string | undefined, fallback: Date, endOfDay: boolean): Date {
  if (!value) {
    return fallback
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return fallback
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    if (endOfDay) {
      parsed.setUTCHours(23, 59, 59, 999)
    } else {
      parsed.setUTCHours(0, 0, 0, 0)
    }
  }
  return parsed
}

function chooseDefaultGranularity(from: Date, to: Date): AnalyticsGranularity {
  const spanDays = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / MS_PER_DAY))
  if (spanDays <= 35) {
    return "day"
  }
  if (spanDays <= 180) {
    return "week"
  }
  return "month"
}

export function resolveDateRange(input: {
  readonly preset?: DateRangePreset | undefined
  readonly from?: string | undefined
  readonly to?: string | undefined
  readonly granularity?: AnalyticsGranularity | undefined
}): ResolvedDateRange {
  const now = new Date()
  const defaultTo = new Date(now)
  defaultTo.setUTCHours(23, 59, 59, 999)

  const hasCustomDates = Boolean(input.from || input.to)
  const preset: DateRangePreset =
    input.preset ?? (hasCustomDates ? "custom" : "30d")

  let from: Date
  let to: Date

  if (preset === "custom" && hasCustomDates) {
    const fallbackFrom = new Date(defaultTo.getTime() - 29 * MS_PER_DAY)
    fallbackFrom.setUTCHours(0, 0, 0, 0)
    from = parseIsoDate(input.from, fallbackFrom, false)
    to = parseIsoDate(input.to, defaultTo, true)
    if (from.getTime() > to.getTime()) {
      const swap = from
      from = to
      to = swap
    }
  } else {
    const days = preset === "custom" ? 30 : PRESET_DAYS[preset]
    to = defaultTo
    from = new Date(defaultTo.getTime() - (days - 1) * MS_PER_DAY)
    from.setUTCHours(0, 0, 0, 0)
  }

  const granularity = input.granularity ?? chooseDefaultGranularity(from, to)

  return {
    preset,
    from,
    to,
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    granularity,
  }
}

export function toBucketKey(date: Date, granularity: AnalyticsGranularity): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")

  if (granularity === "month") {
    return `${y}-${m}`
  }

  if (granularity === "week") {
    const utcDay = date.getUTCDay()
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay
    const monday = new Date(Date.UTC(y, date.getUTCMonth(), date.getUTCDate() + diffToMonday))
    const wy = monday.getUTCFullYear()
    const wm = String(monday.getUTCMonth() + 1).padStart(2, "0")
    const wd = String(monday.getUTCDate()).padStart(2, "0")
    return `${wy}-${wm}-${wd}`
  }

  return `${y}-${m}-${d}`
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const

export function formatBucketLabel(bucketKey: string, granularity: AnalyticsGranularity): string {
  const parts = bucketKey.split("-")
  const year = Number(parts[0] ?? 0)
  const monthIdx = Number(parts[1] ?? 1) - 1
  const monthName = MONTH_NAMES[monthIdx] ?? ""

  if (granularity === "month") {
    return `${monthName} ${String(year).slice(-2)}`
  }

  const day = Number(parts[2] ?? 1)
  if (granularity === "week") {
    return `Wk ${monthName} ${day}`
  }
  return `${monthName} ${day}`
}

export function enumerateBuckets(range: ResolvedDateRange): readonly string[] {
  const keys: string[] = []
  const seen = new Set<string>()
  const cursor = new Date(range.from.getTime())

  while (cursor.getTime() <= range.to.getTime()) {
    const key = toBucketKey(cursor, range.granularity)
    if (!seen.has(key)) {
      seen.add(key)
      keys.push(key)
    }
    if (range.granularity === "month") {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1)
    } else if (range.granularity === "week") {
      cursor.setUTCDate(cursor.getUTCDate() + 7)
    } else {
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
  }

  const endKey = toBucketKey(range.to, range.granularity)
  if (!seen.has(endKey)) {
    keys.push(endKey)
  }

  return keys
}
