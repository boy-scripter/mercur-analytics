import { useState } from "react"
import { Text } from "@medusajs/ui"
import type { AnalyticsTimeseriesPoint } from "../lib/api-types"
import { formatCompactCurrency, formatCurrency, formatNumber } from "./format"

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

function tooltipAlignClass(xPct: number): string {
  if (xPct > 68) return "-translate-x-full -ml-2"
  if (xPct < 24) return "translate-x-0 ml-2"
  return "-translate-x-1/2"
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
  const barW = Math.max(4, Math.min(20, groupW * 0.34))
  const gap = Math.max(1.5, barW * 0.18)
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
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            <Text size="xsmall" className="text-ui-fg-subtle">
              Delivered
            </Text>
            <Text size="xsmall" weight="plus" className="text-ui-fg-base tabular-nums">
              {formatNumber(totalDelivered)}
            </Text>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-500" />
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
          className="block h-60 w-full"
          role="img"
          aria-label="Delivered versus returns chart"
        >
          <defs>
            <linearGradient id="mercur-delivered-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="1" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id="mercur-returns-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="1" />
              <stop offset="100%" stopColor="#e11d48" stopOpacity="0.72" />
            </linearGradient>
          </defs>

          {ticks.map((tick) => {
            const y = PADDING.top + innerH - (tick / chartMax) * innerH
            return (
              <g key={tick}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-ui-border-base"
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
            const deliveredH = (point.delivered / chartMax) * innerH
            const returnsH = (point.returns / chartMax) * innerH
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
                  fill="currentColor"
                  className="text-ui-bg-subtle-hover"
                  opacity={isHovered ? 0.55 : 0}
                />
                <rect
                  x={cx - barW - gap / 2}
                  y={PADDING.top + innerH - deliveredH}
                  width={barW}
                  height={Math.max(0, deliveredH)}
                  rx={3}
                  fill="url(#mercur-delivered-grad)"
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.4}
                />
                <rect
                  x={cx + gap / 2}
                  y={PADDING.top + innerH - returnsH}
                  width={barW}
                  height={Math.max(0, returnsH)}
                  rx={3}
                  fill="url(#mercur-returns-grad)"
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.4}
                />
                {idx % labelStep === 0 || idx === data.length - 1 ? (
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
            className={`bg-ui-bg-base border-ui-border-base pointer-events-none absolute top-2 z-20 min-w-[144px] rounded-lg border px-3 py-2 shadow-lg transition-all duration-75 ${tooltipAlignClass(hoveredXPct)}`}
            style={{ left: `${hoveredXPct}%` }}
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
                <Text size="xsmall" className="text-emerald-600">Delivered</Text>
                <Text size="xsmall" weight="plus" className="text-emerald-600">
                  {formatNumber(hovered.delivered)}
                </Text>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" className="text-rose-600">Returns</Text>
                <Text size="xsmall" weight="plus" className="text-rose-600">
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
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-violet-500" />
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
              <Text size="xsmall" weight="plus" className="text-violet-600 tabular-nums">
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
          className="block h-60 w-full"
          role="img"
          aria-label="Coupon savings over time chart"
        >
          <defs>
            <linearGradient id="mercur-coupon-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {ticks.map((tick, i) => {
            const y = PADDING.top + innerH - (tick / chartMax) * innerH
            return (
              <g key={i}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-ui-border-base"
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
              <path d={areaPath} fill="url(#mercur-coupon-area)" />
              <path
                d={linePath}
                fill="none"
                stroke="#7c3aed"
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
              stroke="#7c3aed"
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
                  fill={isHovered ? "#7c3aed" : point.coupon_savings > 0 ? "#8b5cf6" : "#a1a1aa"}
                  stroke="#ffffff"
                  strokeWidth={isHovered ? 2.5 : 1.5}
                />
                {idx % labelStep === 0 || idx === data.length - 1 ? (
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
            className={`bg-ui-bg-base border-ui-border-base pointer-events-none absolute top-2 z-20 min-w-[164px] rounded-lg border px-3 py-2 shadow-lg transition-all duration-75 ${tooltipAlignClass(hoveredXPct)}`}
            style={{ left: `${hoveredXPct}%` }}
          >
            <Text size="xsmall" weight="plus" className="text-ui-fg-base mb-1 border-b border-ui-border-base pb-1">
              {hoveredEntry.point.label}
            </Text>
            <div className="flex flex-col gap-0.5 pt-0.5 tabular-nums">
              <div className="flex items-center justify-between gap-4">
                <Text size="xsmall" className="text-violet-600">Savings</Text>
                <Text size="xsmall" weight="plus" className="text-violet-600">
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
      color: "#10b981",
      bar: "bg-emerald-500",
      dot: "bg-emerald-500",
      text: "text-emerald-600",
    },
    {
      label: "In Progress",
      value: inProgress,
      color: "#3b82f6",
      bar: "bg-blue-500",
      dot: "bg-blue-500",
      text: "text-blue-600",
    },
    {
      label: "Returned",
      value: returned,
      color: "#f43f5e",
      bar: "bg-rose-500",
      dot: "bg-rose-500",
      text: "text-rose-600",
    },
    {
      label: "Canceled",
      value: canceled,
      color: "#a1a1aa",
      bar: "bg-zinc-400",
      dot: "bg-zinc-400",
      text: "text-zinc-500",
    },
  ] as const

  const radius = 58
  const strokeWidth = 18
  const circumference = 2 * Math.PI * radius
  let cumulativeOffset = 0

  const activeSegment = segments.find((s) => s.label === activeLabel)

  return (
    <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[200px_1fr]">
      <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" role="img" aria-label="Order status donut chart">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-ui-bg-subtle"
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
                    stroke={seg.color}
                    strokeWidth={activeLabel === seg.label ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${Math.max(1, dash - 2)} ${circumference}`}
                    strokeDashoffset={-offset}
                    strokeLinecap="butt"
                    opacity={isActive ? 1 : 0.35}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setActiveLabel(seg.label)}
                    onMouseLeave={() => setActiveLabel(null)}
                  />
                )
              })
            : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-ui-fg-base text-2xl font-semibold tracking-tight tabular-nums">
            {formatNumber(activeSegment ? activeSegment.value : total)}
          </span>
          <span className="text-ui-fg-muted text-[11px] font-medium">
            {activeSegment ? activeSegment.label : "Total Orders"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {segments.map((seg) => {
          const pct = total > 0 ? (seg.value / total) * 100 : 0
          const isActive = activeLabel === seg.label
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setActiveLabel(seg.label)}
              onMouseLeave={() => setActiveLabel(null)}
              className={`flex flex-col gap-2 rounded-xl border p-3.5 transition-all cursor-pointer ${
                isActive
                  ? "bg-ui-bg-subtle border-ui-border-strong shadow-sm"
                  : "bg-ui-bg-base border-ui-border-base hover:bg-ui-bg-subtle/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${seg.dot}`} />
                  <Text size="small" weight="plus" className="text-ui-fg-base truncate">
                    {seg.label}
                  </Text>
                </div>
                <Text size="xsmall" weight="plus" className={`${seg.text} tabular-nums`}>
                  {pct.toFixed(1)}%
                </Text>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <Text size="large" weight="plus" className="text-ui-fg-base tabular-nums">
                  {formatNumber(seg.value)}
                </Text>
                <Text size="xsmall" className="text-ui-fg-muted">
                  of {formatNumber(total)}
                </Text>
              </div>
              <div className="bg-ui-bg-subtle h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className={`${seg.bar} h-full rounded-full transition-all duration-300`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
