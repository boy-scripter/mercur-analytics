import { useState, type ReactNode } from "react"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import {
  Badge,
  Button,
  Container,
  DropdownMenu,
  Heading,
  Input,
  Select,
  Table,
  Text,
  toast,
} from "@medusajs/ui"
import {
  ArrowDownTray,
  ArrowPath,
  ArrowUturnLeft,
  ChartBar,
  CheckCircleSolid,
  CurrencyDollar,
  ReceiptPercent,
  Spinner,
} from "@medusajs/icons"
import type {
  AnalyticsExportDataset,
  AnalyticsExportRequestBody,
  AnalyticsExportResponse,
  AnalyticsGranularity,
  AnalyticsOverviewResponse,
  AnalyticsQueryParams,
  DateRangePreset,
} from "../lib/api-types"
import { CouponSavingsChart, DeliveredVsReturnsChart, StatusBreakdownBar } from "./charts"
import { formatCurrency, formatNumber, formatPercent } from "./format"
import { autoFitColumns, CHART_COLORS, TONES, type Tone } from "./theme"

const PRESETS: readonly { readonly value: DateRangePreset; readonly label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "365d", label: "1Y" },
  { value: "custom", label: "Custom" },
]

const GRANULARITIES: readonly { readonly value: AnalyticsGranularity; readonly label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
]

const ALL_VALUE = "__ALL__"
const UPDATING_OPACITY = 0.35

function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message
  }
  return "Something went wrong while loading analytics."
}

interface AnalyticsDashboardProps {
  readonly scope: "admin" | "vendor"
  readonly fetchOverview: (params: AnalyticsQueryParams) => Promise<AnalyticsOverviewResponse>
  readonly requestExport: (body: AnalyticsExportRequestBody) => Promise<AnalyticsExportResponse>
}

interface KpiCardProps {
  readonly label: string
  readonly value: string
  readonly hint: string
  readonly icon: ReactNode
  readonly tone: Tone
  readonly progressPercent: number
  readonly badge: {
    readonly text: string
    readonly color: "green" | "red" | "purple" | "blue" | "grey"
  }
}

function KpiCard({
  label,
  value,
  hint,
  icon,
  tone,
  progressPercent,
  badge,
}: KpiCardProps) {
  const clamped = Math.max(0, Math.min(100, progressPercent))

  return (
    <Container className="relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden p-4">
      <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: tone.solid }} />

      <div className="flex items-start justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: tone.soft, color: tone.solid }}
          >
            {icon}
          </div>
          <Text size="small" weight="plus" className="text-ui-fg-subtle truncate">
            {label}
          </Text>
        </div>
        <Badge size="2xsmall" color={badge.color} className="shrink-0">
          {badge.text}
        </Badge>
      </div>

      <div className="flex flex-col gap-1 min-w-0">
        <Heading
          level="h2"
          className="tabular-nums truncate"
          style={{ fontSize: 22, lineHeight: "30px" }}
        >
          {value}
        </Heading>
        <Text size="xsmall" className="text-ui-fg-muted truncate">
          {hint}
        </Text>
      </div>

      <div
        className="h-1.5 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: CHART_COLORS.track }}
      >
        <div
          className="h-full rounded-full"
          style={{ width: `${clamped}%`, backgroundColor: tone.solid }}
        />
      </div>
    </Container>
  )
}

interface ResultsRegionProps {
  readonly isUpdating: boolean
  readonly children: ReactNode
}

/**
 * Dims outdated results and shows a loading pill while new ones load. The layout stays in place, so
 * filtering from the coupon table at the bottom of the page does not move the scroll position.
 */
function ResultsRegion({ isUpdating, children }: ResultsRegionProps) {
  return (
    <div className="relative" aria-busy={isUpdating}>
      {/* Zero height so the pill floats over the results; sticky so it stays visible on scroll. */}
      <div
        role="status"
        className="flex justify-center"
        style={{ position: "sticky", top: 24, height: 0, zIndex: 10 }}
      >
        {isUpdating ? (
          <div
            className="bg-ui-bg-base text-ui-fg-base shadow-elevation-flyout flex items-center gap-2 rounded-full px-4"
            style={{ height: 36, marginTop: 24, flexShrink: 0 }}
          >
            <Spinner className="animate-spin" />
            <Text size="small" weight="plus">
              Updating results…
            </Text>
          </div>
        ) : null}
      </div>
      <div
        className="flex flex-col gap-4"
        style={{
          opacity: isUpdating ? UPDATING_OPACITY : 1,
          pointerEvents: isUpdating ? "none" : "auto",
          transition: "opacity 150ms ease",
        }}
      >
        {children}
      </div>
    </div>
  )
}

export function AnalyticsDashboard({
  scope,
  fetchOverview,
  requestExport,
}: AnalyticsDashboardProps) {
  const [preset, setPreset] = useState<DateRangePreset>("30d")
  const [customFrom, setCustomFrom] = useState<string>("")
  const [customTo, setCustomTo] = useState<string>("")
  const [granularity, setGranularity] = useState<AnalyticsGranularity | "auto">("auto")
  const [couponCode, setCouponCode] = useState<string>(ALL_VALUE)
  const [currencyCode, setCurrencyCode] = useState<string>(ALL_VALUE)
  const [sellerId, setSellerId] = useState<string>(ALL_VALUE)

  const hasActiveFilters =
    preset !== "30d" ||
    granularity !== "auto" ||
    couponCode !== ALL_VALUE ||
    currencyCode !== ALL_VALUE ||
    (scope === "admin" && sellerId !== ALL_VALUE)

  const clearFilters = () => {
    setPreset("30d")
    setCustomFrom("")
    setCustomTo("")
    setGranularity("auto")
    setCouponCode(ALL_VALUE)
    setCurrencyCode(ALL_VALUE)
    setSellerId(ALL_VALUE)
  }

  const queryParams: AnalyticsQueryParams = {
    preset,
    ...(preset === "custom" && customFrom ? { from: customFrom } : {}),
    ...(preset === "custom" && customTo ? { to: customTo } : {}),
    ...(granularity !== "auto" ? { granularity } : {}),
    ...(couponCode !== ALL_VALUE ? { coupon_code: couponCode } : {}),
    ...(currencyCode !== ALL_VALUE ? { currency_code: currencyCode } : {}),
    ...(scope === "admin" && sellerId !== ALL_VALUE ? { seller_id: sellerId } : {}),
  }

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["mercur-analytics", scope, queryParams],
    queryFn: () => fetchOverview(queryParams),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    // Keep the current charts on screen, dimmed by ResultsRegion, while a filter change loads.
    placeholderData: keepPreviousData,
  })

  const exportMutation = useMutation({
    mutationFn: (dataset: AnalyticsExportDataset) =>
      requestExport({ ...queryParams, dataset }),
    onSuccess: (response) => {
      toast.success("CSV export on its way", {
        description: response.message,
      })
    },
    onError: (err) => {
      toast.error("Failed to start export", {
        description: toErrorMessage(err),
      })
    },
  })

  const activeCurrency = data?.currency_code ?? "usd"
  const availableCurrencies = data?.available_currencies ?? []
  const availableCoupons = data?.available_coupons ?? []
  const sellers = data?.sellers ?? []
  const maxCouponSaving = Math.max(
    1,
    ...(data?.coupons.map((row) => row.total_savings) ?? [0])
  )
  const netRatio =
    data && data.kpis.gross_revenue > 0
      ? (data.kpis.net_revenue / data.kpis.gross_revenue) * 100
      : 0

  return (
    <div className="flex flex-col gap-4 pb-8 pt-2">
      <Container className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-ui-bg-subtle border-ui-border-base flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-ui-fg-base">
              <ChartBar />
            </div>
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Heading level="h1">
                  {scope === "admin" ? "Marketplace Analytics" : "Store Analytics"}
                </Heading>
                <Badge size="2xsmall" color="grey">
                  {activeCurrency.toUpperCase()}
                </Badge>
              </div>
              <Text size="small" className="text-ui-fg-subtle truncate">
                Delivered orders, returns, and coupon savings from core Medusa order records.
              </Text>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="small"
              onClick={() => void refetch()}
              isLoading={isFetching}
            >
              <ArrowPath />
              Refresh
            </Button>

            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <Button
                  variant="primary"
                  size="small"
                  isLoading={exportMutation.isPending}
                >
                  <ArrowDownTray />
                  Email CSV
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onClick={() => exportMutation.mutate("overview")}>
                  Overview Time Series (CSV)
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => exportMutation.mutate("orders")}>
                  Orders Breakdown (CSV)
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => exportMutation.mutate("coupons")}>
                  Coupon Performance (CSV)
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-ui-border-base pt-4">
          <div className="bg-ui-bg-subtle border-ui-border-base inline-flex h-8 items-center gap-0.5 rounded-lg border p-0.5">
            {PRESETS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setPreset(item.value)}
                className={`inline-flex h-full items-center justify-center rounded-md px-3 text-xs font-medium leading-none transition-all ${
                  preset === item.value
                    ? "bg-ui-bg-base text-ui-fg-base shadow-borders-base"
                    : "text-ui-fg-subtle hover:text-ui-fg-base"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {preset === "custom" ? (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                size="small"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Start date"
              />
              <Text size="xsmall" className="text-ui-fg-muted">
                to
              </Text>
              <Input
                type="date"
                size="small"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="End date"
              />
            </div>
          ) : null}

          <div style={{ width: 120 }}>
            <Select
              size="small"
              value={granularity}
              onValueChange={(value) =>
                setGranularity(value as AnalyticsGranularity | "auto")
              }
            >
              <Select.Trigger>
                <Select.Value placeholder="Interval" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="auto">Auto</Select.Item>
                {GRANULARITIES.map((g) => (
                  <Select.Item key={g.value} value={g.value}>
                    {g.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>

          <div style={{ width: 160 }}>
            <Select value={couponCode} onValueChange={setCouponCode} size="small">
              <Select.Trigger>
                <Select.Value placeholder="All Coupons" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={ALL_VALUE}>All Coupons</Select.Item>
                {availableCoupons.map((code) => (
                  <Select.Item key={code} value={code}>
                    {code}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>

          {availableCurrencies.length > 1 ? (
            <div style={{ width: 120 }}>
              <Select value={currencyCode} onValueChange={setCurrencyCode} size="small">
                <Select.Trigger>
                  <Select.Value placeholder={activeCurrency.toUpperCase()} />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value={ALL_VALUE}>
                    Default ({activeCurrency.toUpperCase()})
                  </Select.Item>
                  {availableCurrencies.map((cur) => (
                    <Select.Item key={cur} value={cur}>
                      {cur.toUpperCase()}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          ) : null}

          {scope === "admin" && sellers.length > 0 ? (
            <div style={{ width: 180 }}>
              <Select value={sellerId} onValueChange={setSellerId} size="small">
                <Select.Trigger>
                  <Select.Value placeholder="All Sellers" />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value={ALL_VALUE}>All Sellers</Select.Item>
                  {sellers.map((s) => (
                    <Select.Item key={s.id} value={s.id}>
                      {s.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          ) : null}

          {hasActiveFilters ? (
            <Button variant="transparent" size="small" onClick={clearFilters}>
              Reset
            </Button>
          ) : null}
        </div>
      </Container>

      {isError ? (
        <Container className="flex flex-wrap items-center justify-between gap-3 p-5">
          <Text size="small" className="text-ui-fg-error">
            {toErrorMessage(error)}
          </Text>
          <Button
            variant="secondary"
            size="small"
            onClick={() => void refetch()}
            isLoading={isFetching}
          >
            Try again
          </Button>
        </Container>
      ) : null}

      {isLoading ? (
        <div className="grid gap-4" style={autoFitColumns(220)}>
          {[0, 1, 2, 3].map((i) => (
            <Container key={i} className="h-32 animate-pulse p-4">
              <div className="bg-ui-bg-subtle h-4 w-24 rounded" />
              <div className="bg-ui-bg-subtle mt-4 h-7 w-24 rounded" />
              <div className="bg-ui-bg-subtle mt-4 h-1.5 w-full rounded-full" />
            </Container>
          ))}
        </div>
      ) : null}

      {data ? (
        <ResultsRegion isUpdating={isFetching}>
          <div className="grid gap-4" style={autoFitColumns(220)}>
            <KpiCard
              label="Total Delivered"
              value={formatNumber(data.kpis.total_delivered)}
              hint={`${formatNumber(data.kpis.total_orders)} total orders`}
              icon={<CheckCircleSolid />}
              tone={TONES.green}
              progressPercent={data.kpis.delivery_rate}
              badge={{
                text: formatPercent(data.kpis.delivery_rate),
                color: "green",
              }}
            />
            <KpiCard
              label="Total Returns"
              value={formatNumber(data.kpis.total_returns)}
              hint={`Value: ${formatCurrency(data.kpis.total_return_value, activeCurrency)}`}
              icon={<ArrowUturnLeft />}
              tone={TONES.red}
              progressPercent={data.kpis.return_rate}
              badge={{
                text: formatPercent(data.kpis.return_rate),
                color: "red",
              }}
            />
            <KpiCard
              label={
                data.applied_filters.coupon_code
                  ? `Coupon: ${data.applied_filters.coupon_code}`
                  : "Coupon Savings"
              }
              value={formatCurrency(data.kpis.total_coupon_savings, activeCurrency)}
              hint={`${formatNumber(data.kpis.coupon_orders_count)} orders · avg ${formatCurrency(data.kpis.avg_coupon_saving, activeCurrency)}`}
              icon={<ReceiptPercent />}
              tone={TONES.purple}
              progressPercent={data.kpis.coupon_usage_rate}
              badge={{
                text: `${formatPercent(data.kpis.coupon_usage_rate)} used`,
                color: "purple",
              }}
            />
            <KpiCard
              label="Net Revenue"
              value={formatCurrency(data.kpis.net_revenue, activeCurrency)}
              hint={`Gross: ${formatCurrency(data.kpis.gross_revenue, activeCurrency)}`}
              icon={<CurrencyDollar />}
              tone={TONES.blue}
              progressPercent={netRatio}
              badge={{
                text: `${formatPercent(netRatio)} net`,
                color: "blue",
              }}
            />
          </div>

          <div className="grid gap-4" style={autoFitColumns(420)}>
            <Container className="flex flex-col gap-2 p-6">
              <Heading level="h2">Delivered vs. Returns</Heading>
              <Text size="small" className="text-ui-fg-subtle mb-1">
                Core fulfillment deliveries compared with non-canceled returns.
              </Text>
              <DeliveredVsReturnsChart data={data.timeseries} />
            </Container>

            <Container className="flex flex-col gap-2 p-6">
              <Heading level="h2">
                {data.applied_filters.coupon_code
                  ? `Coupon Savings: ${data.applied_filters.coupon_code}`
                  : "Coupon Savings Over Time"}
              </Heading>
              <Text size="small" className="text-ui-fg-subtle mb-1">
                Discount savings applied via promotion codes ({activeCurrency.toUpperCase()}).
              </Text>
              <CouponSavingsChart data={data.timeseries} currencyCode={activeCurrency} />
            </Container>
          </div>

          <Container className="flex flex-col gap-3 p-6">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h2">Order Status Breakdown</Heading>
              <Text size="xsmall" className="text-ui-fg-muted tabular-nums">
                {formatNumber(data.kpis.total_orders)} total orders
              </Text>
            </div>
            <StatusBreakdownBar
              delivered={data.status_breakdown.delivered}
              inProgress={data.status_breakdown.in_progress}
              returned={data.status_breakdown.returned}
              canceled={data.status_breakdown.canceled}
            />
          </Container>

          <Container className="divide-y p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
              <div>
                <Heading level="h2">Coupon Performance</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  Click any coupon row to filter charts and KPI cards.
                </Text>
              </div>
              {data.applied_filters.coupon_code ? (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setCouponCode(ALL_VALUE)}
                >
                  Clear Coupon Filter
                </Button>
              ) : null}
            </div>

            {data.coupons.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <Text size="small" className="text-ui-fg-subtle">
                  No coupon usage found for the selected filters.
                </Text>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>Coupon Code</Table.HeaderCell>
                      <Table.HeaderCell className="text-right">Orders</Table.HeaderCell>
                      <Table.HeaderCell className="text-right" style={{ minWidth: 180 }}>
                        Total Savings
                      </Table.HeaderCell>
                      <Table.HeaderCell className="text-right">Avg Saving</Table.HeaderCell>
                      <Table.HeaderCell className="text-right">Gross Value</Table.HeaderCell>
                      <Table.HeaderCell className="text-right">Returns</Table.HeaderCell>
                      <Table.HeaderCell className="text-right">Return Rate</Table.HeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {data.coupons.map((row) => {
                      const isSelected = couponCode === row.code
                      const sharePct = (row.total_savings / maxCouponSaving) * 100
                      return (
                        <Table.Row
                          key={row.code}
                          className={`cursor-pointer ${isSelected ? "bg-ui-bg-highlight" : ""}`}
                          onClick={() =>
                            setCouponCode(isSelected ? ALL_VALUE : row.code)
                          }
                        >
                          <Table.Cell>
                            <Badge size="small" color="purple">
                              {row.code}
                            </Badge>
                          </Table.Cell>
                          <Table.Cell className="text-right tabular-nums">
                            {formatNumber(row.orders_count)}
                          </Table.Cell>
                          <Table.Cell className="text-right">
                            <div className="flex flex-col gap-1" style={{ alignItems: "flex-end" }}>
                              <span className="font-medium tabular-nums">
                                {formatCurrency(row.total_savings, activeCurrency)}
                              </span>
                              <div
                                className="h-1 overflow-hidden rounded-full"
                                style={{ width: 96, backgroundColor: CHART_COLORS.track }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${sharePct}%`, backgroundColor: TONES.purple.solid }}
                                />
                              </div>
                            </div>
                          </Table.Cell>
                          <Table.Cell className="text-right tabular-nums">
                            {formatCurrency(row.avg_saving, activeCurrency)}
                          </Table.Cell>
                          <Table.Cell className="text-right tabular-nums">
                            {formatCurrency(row.gross_order_value, activeCurrency)}
                          </Table.Cell>
                          <Table.Cell className="text-right tabular-nums">
                            {formatNumber(row.returns_count)}
                          </Table.Cell>
                          <Table.Cell className="text-right tabular-nums">
                            <Badge
                              size="2xsmall"
                              color={row.return_rate > 15 ? "red" : "grey"}
                            >
                              {formatPercent(row.return_rate)}
                            </Badge>
                          </Table.Cell>
                        </Table.Row>
                      )
                    })}
                  </Table.Body>
                </Table>
              </div>
            )}
          </Container>
        </ResultsRegion>
      ) : null}
    </div>
  )
}
