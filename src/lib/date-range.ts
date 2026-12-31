import type { AnalyticsGranularity, DateRangePreset } from "./api-types"

const MS_PER_DAY = 24 * 60 * 60 * 1000

const DEFAULT_PRESET = "30d"

type RollingPreset = Exclude<DateRangePreset, "custom">

interface PresetWindow {
  readonly days: number
  /** How many days before today the window ends. */
  readonly endsDaysAgo: number
}

const PRESET_WINDOWS: Readonly<Record<RollingPreset, PresetWindow>> = {
  today: { days: 1, endsDaysAgo: 0 },
  yesterday: { days: 1, endsDaysAgo: 1 },
  "7d": { days: 7, endsDaysAgo: 0 },
  "30d": { days: 30, endsDaysAgo: 0 },
  "90d": { days: 90, endsDaysAgo: 0 },
  "365d": { days: 365, endsDaysAgo: 0 },
}

interface DateBounds {
  readonly from: Date
  readonly to: Date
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

function startOfUtcDay(date: Date): Date {
  const start = new Date(date)
  start.setUTCHours(0, 0, 0, 0)
  return start
}

function endOfUtcDay(date: Date): Date {
  const end = new Date(date)
  end.setUTCHours(23, 59, 59, 999)
  return end
}

function subtractDays(date: Date, days: number): Date {
  return new Date(date.getTime() - days * MS_PER_DAY)
}

function getPresetBounds(preset: RollingPreset, now: Date): DateBounds {
  const { days, endsDaysAgo } = PRESET_WINDOWS[preset]
  const to = endOfUtcDay(subtractDays(now, endsDaysAgo))
  const from = startOfUtcDay(subtractDays(to, days - 1))
  return { from, to }
}

/** A missing or invalid date falls back to the default preset's bound; reversed dates are swapped. */
function getCustomBounds(
  fromInput: string | undefined,
  toInput: string | undefined,
  now: Date
): DateBounds {
  const fallback = getPresetBounds(DEFAULT_PRESET, now)
  const from = parseIsoDate(fromInput, fallback.from, false)
  const to = parseIsoDate(toInput, fallback.to, true)
  const isReversed = from.getTime() > to.getTime()
  return isReversed ? { from: to, to: from } : { from, to }
}

export function resolveDateRange(input: {
  readonly preset?: DateRangePreset | undefined
  readonly from?: string | undefined
  readonly to?: string | undefined
  readonly granularity?: AnalyticsGranularity | undefined
}): ResolvedDateRange {
  const now = new Date()
  const hasCustomDates = Boolean(input.from || input.to)
  const defaultPreset = hasCustomDates ? "custom" : DEFAULT_PRESET
  const preset: DateRangePreset = input.preset ?? defaultPreset

  const { from, to } =
    preset === "custom"
      ? getCustomBounds(input.from, input.to, now)
      : getPresetBounds(preset, now)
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
