import { useState } from "react"
import { Text } from "@medusajs/ui"
import type { AnalyticsTimeseriesPoint } from "../lib/api-types"
import { formatCompactCurrency, formatCurrency, formatNumber } from "./format"
import { autoFitColumns, CHART_COLORS, TONES } from "./theme"

const CHART_WIDTH = 640
const CHART_HEIGHT = 248
const PADDING = { top: 20, right: 20, bottom: 32, left: 56 }

function getTickValues(maxValue: number): readonly number[] {
  if (maxValue <= 0) {
    return [0, 1, 2, 3, 4]
  }
  const step = Math.ceil(maxValue / 4)
  return [0, step, step * 2, step * 3, step * 4]
}

function getLabelStep(count: number): number {
  if (count <= 8) return 1
  if (count <= 16) return 2
  if (count <= 28) return 4
  return Math.ceil(count / 8)
}

/** Labels every nth bucket plus the last one, skipping a label that would collide with the last. */
function isLabelVisible(idx: number, count: number, step: number): boolean {
  const lastIdx = count - 1
  if (idx === lastIdx) return true
  return idx % step === 0 && lastIdx - idx >= step
}

/** Keeps very small non-zero values visible next to large ones. */
function getBarHeight(value: number, chartMax: number, innerH: number): number {
  return value > 0 ? Math.max(2, (value / chartMax) * innerH) : 0
}

function getTooltipStyle(xPct: number, minWidth: number) {
  let transform = "translateX(-50%)"
  if (xPct > 68) transform = "translateX(calc(-100% - 8px))"
  if (xPct < 24) transform = "translateX(8px)"
  return { left: `${xPct}%`, transform, minWidth }
}

function LegendDot({ color }: { readonly color: string }) {
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: 10, height: 10, backgroundColor: color }}
    />
  )
}

interface DualSeriesChartProps {
  readonly data: readonly AnalyticsTimeseriesPoint[]
}

export function DeliveredVsReturnsChart({ data }: DualSeriesChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const totalDelivered = data.reduce((sum, d) => sum + d.delivered, 0)
  const totalReturns = data.reduce((sum, d) => sum + d.returns, 0)
  const hasAnyValue = totalDelivered > 0 || totalReturns > 0

  const maxCount = Math.max(1, ...data.map((d) => Math.max(d.delivered, d.returns)))
  const ticks = getTickValues(maxCount)
  const chartMax = ticks[ticks.length - 1] ?? 4

  const innerW = CHART_WIDTH - PADDING.left - PADDING.right
  const innerH = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const groupW = data.length > 0 ? innerW / data.length : innerW
  // Sized from the slot, so bars of neighbouring buckets never cover each other.
  const barW = Math.min(20, groupW * 0.36)
  const gap = barW * 0.2
  const labelStep = getLabelStep(data.length)

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : undefined
  const hoveredXPct =
    hoveredIdx !== null
      ? ((PADDING.left + hoveredIdx * groupW + groupW / 2) / CHART_WIDTH) * 100
      : 50

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <LegendDot color={TONES.green.solid} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              Delivered
            </Text>
            <Text size="xsmall" weight="plus" className="text-ui-fg-base tabular-nums">
              {formatNumber(totalDelivered)}
            </Text>
          </div>
          <div className="flex items-center gap-1.5">
            <LegendDot color={TONES.red.solid} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              Returns
            </Text>
            <Text size="xsmall" weight="plus" className="text-ui-fg-base tabular-nums">
              {formatNumber(totalReturns)}
            </Text>
          </div>
        </div>
        {!hasAnyValue ? (
          <Text size="xsmall" className="text-ui-fg-muted">
            No deliveries or returns in this range
          </Text>
        ) : null}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="block h-auto w-full"
          role="img"
          aria-label="Delivered versus returns chart"
        >
          {ticks.map((tick) => {
            const y = PADDING.top + innerH - (tick / chartMax) * innerH
            return (
              <g key={tick}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  style={{ stroke: CHART_COLORS.grid }}
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={PADDING.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                  className="text-ui-fg-muted"
                >
                  {formatNumber(tick)}
                </text>
              </g>
            )
          })}

          {data.map((point, idx) => {
            const cx = PADDING.left + idx * groupW + groupW / 2
            const deliveredH = getBarHeight(point.delivered, chartMax, innerH)
            const returnsH = getBarHeight(point.returns, chartMax, innerH)
            const isHovered = hoveredIdx === idx

            return (
              <g
                key={point.bucket}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={PADDING.left + idx * groupW}
                  y={PADDING.top}
                  width={groupW}
                  height={innerH}
                  rx={4}
                  style={{ fill: CHART_COLORS.track }}
                  opacity={isHovered ? 1 : 0}
                />
                <rect
                  x={cx - barW - gap / 2}
                  y={PADDING.top + innerH - deliveredH}
                  width={barW}
                  height={deliveredH}
                  rx={Math.min(3, barW / 2)}
                  style={{ fill: TONES.green.solid }}
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.4}
                />
                <rect
                  x={cx + gap / 2}
                  y={PADDING.top + innerH - returnsH}
                  width={barW}
                  height={returnsH}
                  rx={Math.min(3, barW / 2)}
                  style={{ fill: TONES.red.solid }}
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.4}
                />
                {isLabelVisible(idx, data.length, labelStep) ? (
                  <text
                    x={cx}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill="currentColor"
                    className={isHovered ? "text-ui-fg-base font-medium" : "text-ui-fg-muted"}
                  >
                    {point.label}
                  </text>
                ) : null}
              </g>
            )
          })}
        </svg>

        {hovered ? (
          <div
            className="bg-ui-bg-base border-ui-border-base pointer-events-none absolute top-2 z-10 rounded-lg border px-3 py-2 shadow-lg"
            style={getTooltipStyle(hoveredXPct, 144)}
          >
            <Text size="xsmall" weight="plus" className="text-ui-fg-base mb-1 border-b border-ui-border-base pb-1">
              {hovered.label}
            </Text>
            <div className="flex flex-col gap-0.5 pt-0.5 tabular-nums">
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" className="text-ui-fg-subtle">Orders</Text>
                <Text size="xsmall" weight="plus" className="text-ui-fg-base">
                  {formatNumber(hovered.orders)}
                </Text>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" style={{ color: TONES.green.text }}>Delivered</Text>
                <Text size="xsmall" weight="plus" style={{ color: TONES.green.text }}>
                  {formatNumber(hovered.delivered)}
                </Text>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" style={{ color: TONES.red.text }}>Returns</Text>
                <Text size="xsmall" weight="plus" style={{ color: TONES.red.text }}>
                  {formatNumber(hovered.returns)}
                </Text>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

interface CouponSavingsChartProps {
  readonly data: readonly AnalyticsTimeseriesPoint[]
  readonly currencyCode: string
}

export function CouponSavingsChart({ data, currencyCode }: CouponSavingsChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const totalSavings = data.reduce((sum, d) => sum + d.coupon_savings, 0)
  const peakPoint = data.reduce<AnalyticsTimeseriesPoint | undefined>(
    (best, d) => (!best || d.coupon_savings > best.coupon_savings ? d : best),
    undefined
  )

  const maxSaving = Math.max(1, ...data.map((d) => d.coupon_savings))
  const chartMax = maxSaving * 1.15
  const ticks = [0, chartMax * 0.25, chartMax * 0.5, chartMax * 0.75, chartMax]

  const innerW = CHART_WIDTH - PADDING.left - PADDING.right
  const innerH = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const count = Math.max(1, data.length)
  const stepX = count > 1 ? innerW / (count - 1) : innerW / 2
  const labelStep = getLabelStep(data.length)

  const points = data.map((point, idx) => {
    const x = count > 1 ? PADDING.left + idx * stepX : PADDING.left + innerW / 2
    const y = PADDING.top + innerH - (point.coupon_savings / chartMax) * innerH
    return { point, x, y, idx }
  })

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ")

  const baselineY = PADDING.top + innerH
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${baselineY} L ${points[0]!.x.toFixed(1)} ${baselineY} Z`
      : ""

  const hoveredEntry = hoveredIdx !== null ? points[hoveredIdx] : undefined
  const hoveredXPct = hoveredEntry ? (hoveredEntry.x / CHART_WIDTH) * 100 : 50

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <LegendDot color={TONES.purple.solid} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              Total
            </Text>
            <Text size="xsmall" weight="plus" className="text-ui-fg-base tabular-nums">
              {formatCurrency(totalSavings, currencyCode)}
            </Text>
          </div>
          {peakPoint && peakPoint.coupon_savings > 0 ? (
            <div className="flex items-center gap-1.5">
              <Text size="xsmall" className="text-ui-fg-muted">
                Peak:
              </Text>
              <Text size="xsmall" weight="plus" className="tabular-nums" style={{ color: TONES.purple.text }}>
                {peakPoint.label} ({formatCompactCurrency(peakPoint.coupon_savings, currencyCode)})
              </Text>
            </div>
          ) : null}
        </div>
        {totalSavings === 0 ? (
          <Text size="xsmall" className="text-ui-fg-muted">
            No coupon savings in this range
          </Text>
        ) : null}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="block h-auto w-full"
          role="img"
          aria-label="Coupon savings over time chart"
        >
          {ticks.map((tick, i) => {
            const y = PADDING.top + innerH - (tick / chartMax) * innerH
            return (
              <g key={i}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  style={{ stroke: CHART_COLORS.grid }}
                  strokeDasharray={i === 0 ? undefined : "3 3"}
                />
                <text
                  x={PADDING.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  className="text-ui-fg-muted"
                >
                  {formatCompactCurrency(tick, currencyCode)}
                </text>
              </g>
            )
          })}

          {points.length > 1 ? (
            <>
              <path d={areaPath} style={{ fill: TONES.purple.solid }} opacity={0.15} />
              <path
                d={linePath}
                fill="none"
                style={{ stroke: TONES.purple.solid }}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          ) : null}

          {hoveredEntry ? (
            <line
              x1={hoveredEntry.x}
              x2={hoveredEntry.x}
              y1={PADDING.top}
              y2={baselineY}
              style={{ stroke: TONES.purple.solid }}
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity={0.55}
            />
          ) : null}

          {points.map(({ point, x, y, idx }) => {
            const isHovered = hoveredIdx === idx
            const hitW = Math.max(16, innerW / Math.max(1, data.length))
            return (
              <g
                key={point.bucket}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x - hitW / 2}
                  y={PADDING.top}
                  width={hitW}
                  height={innerH}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 6 : point.coupon_savings > 0 ? 3.5 : 2}
                  style={{
                    fill: point.coupon_savings > 0 ? TONES.purple.solid : TONES.neutral.solid,
                    stroke: CHART_COLORS.surface,
                  }}
                  strokeWidth={isHovered ? 2.5 : 1.5}
                />
                {isLabelVisible(idx, data.length, labelStep) ? (
                  <text
                    x={x}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill="currentColor"
                    className={isHovered ? "text-ui-fg-base font-medium" : "text-ui-fg-muted"}
                  >
                    {point.label}
                  </text>
                ) : null}
              </g>
            )
          })}
        </svg>

        {hoveredEntry ? (
          <div
            className="bg-ui-bg-base border-ui-border-base pointer-events-none absolute top-2 z-10 rounded-lg border px-3 py-2 shadow-lg"
            style={getTooltipStyle(hoveredXPct, 164)}
          >
            <Text size="xsmall" weight="plus" className="text-ui-fg-base mb-1 border-b border-ui-border-base pb-1">
              {hoveredEntry.point.label}
            </Text>
            <div className="flex flex-col gap-0.5 pt-0.5 tabular-nums">
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" style={{ color: TONES.purple.text }}>Savings</Text>
                <Text size="xsmall" weight="plus" style={{ color: TONES.purple.text }}>
                  {formatCurrency(hoveredEntry.point.coupon_savings, currencyCode)}
                </Text>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" className="text-ui-fg-subtle">Coupon orders</Text>
                <Text size="xsmall" weight="plus" className="text-ui-fg-base">
                  {formatNumber(hoveredEntry.point.coupon_orders)}
                </Text>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

interface StatusBreakdownProps {
  readonly delivered: number
  readonly inProgress: number
  readonly returned: number
  readonly canceled: number
}

export function StatusBreakdownBar({
  delivered,
  inProgress,
  returned,
  canceled,
}: StatusBreakdownProps) {
  const [activeLabel, setActiveLabel] = useState<string | null>(null)
  const total = delivered + inProgress + returned + canceled

  const segments = [
    {
      label: "Delivered",
      value: delivered,
      tone: TONES.green,
    },
    {
      label: "In Progress",
      value: inProgress,
      tone: TONES.blue,
    },
    {
      label: "Returned",
      value: returned,
      tone: TONES.red,
    },
    {
      label: "Canceled",
      value: canceled,
      tone: TONES.neutral,
    },
  ] as const

  const radius = 58
  const strokeWidth = 18
  const circumference = 2 * Math.PI * radius
  let cumulativeOffset = 0

  const activeSegment = segments.find((s) => s.label === activeLabel)

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div
        className="relative mx-auto flex shrink-0 items-center justify-center"
        style={{ width: 160, height: 160 }}
      >
        <svg viewBox="0 0 160 160" className="h-full w-full" style={{ transform: "rotate(-90deg)" }} role="img" aria-label="Order status donut chart">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            style={{ stroke: CHART_COLORS.track }}
            strokeWidth={strokeWidth}
          />
          {total > 0
            ? segments.map((seg) => {
                if (seg.value <= 0) {
                  return null
                }
                const ratio = seg.value / total
                const dash = ratio * circumference
                const offset = cumulativeOffset
                cumulativeOffset += dash
                const isActive = activeLabel === null || activeLabel === seg.label
                return (
                  <circle
                    key={seg.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    style={{ stroke: seg.tone.solid }}
                    strokeWidth={activeLabel === seg.label ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${Math.max(1, dash - 2)} ${circumference}`}
                    strokeDashoffset={-offset}
                    strokeLinecap="butt"
                    opacity={isActive ? 1 : 0.35}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveLabel(seg.label)}
                    onMouseLeave={() => setActiveLabel(null)}
                  />
                )
              })
            : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className="text-ui-fg-base font-medium tabular-nums"
            style={{ fontSize: 24, lineHeight: "32px" }}
          >
            {formatNumber(activeSegment ? activeSegment.value : total)}
          </span>
          <span className="text-ui-fg-muted text-xs font-medium">
            {activeSegment ? activeSegment.label : "Total Orders"}
          </span>
        </div>
      </div>

      <div className="grid flex-1 gap-3" style={{ ...autoFitColumns(200), minWidth: "min(100%, 280px)" }}>
        {segments.map((seg) => {
          const pct = total > 0 ? (seg.value / total) * 100 : 0
          const isActive = activeLabel === seg.label
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setActiveLabel(seg.label)}
              onMouseLeave={() => setActiveLabel(null)}
              className={`flex flex-col gap-2 rounded-xl border p-3 cursor-pointer ${
                isActive
                  ? "bg-ui-bg-subtle border-ui-border-strong shadow-sm"
                  : "bg-ui-bg-base border-ui-border-base hover:bg-ui-bg-subtle-hover"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <LegendDot color={seg.tone.solid} />
                  <Text size="small" weight="plus" className="text-ui-fg-base truncate">
                    {seg.label}
                  </Text>
                </div>
                <Text size="xsmall" weight="plus" className="tabular-nums" style={{ color: seg.tone.text }}>
                  {pct.toFixed(1)}%
                </Text>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Text size="large" weight="plus" className="text-ui-fg-base tabular-nums">
                  {formatNumber(seg.value)}
                </Text>
                <Text size="xsmall" className="text-ui-fg-muted">
                  of {formatNumber(total)}
                </Text>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: CHART_COLORS.track }}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: seg.tone.solid }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
