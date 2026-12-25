import { useState, type ReactNode } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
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

const PRESETS: readonly { readonly value: DateRangePreset; readonly label: string }[] = [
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
  readonly accentClass: string
  readonly iconWrapClass: string
  readonly progressPercent: number
  readonly progressBarClass: string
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
  accentClass,
  iconWrapClass,
  progressPercent,
  progressBarClass,
  badge,
}: KpiCardProps) {
  const clamped = Math.max(0, Math.min(100, progressPercent))

  return (
    <Container className="relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden p-4 shadow-sm transition-shadow hover:shadow-md">
      <div className={`absolute inset-x-0 top-0 h-1 ${accentClass}`} />

      <div className="flex items-start justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconWrapClass}`}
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
          className="text-xl font-semibold tracking-tight tabular-nums truncate sm:text-2xl"
        >
          {value}
        </Heading>
        <Text size="xsmall" className="text-ui-fg-muted truncate">
          {hint}
        </Text>
      </div>

      <div className="bg-ui-bg-subtle h-1.5 w-full overflow-hidden rounded-full">
        <div
          className={`h-full rounded-full transition-all duration-300 ${progressBarClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </Container>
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
  const [exportNotice, setExportNotice] = useState<string | null>(null)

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
  })

  const exportMutation = useMutation({
    mutationFn: (dataset: AnalyticsExportDataset) =>
      requestExport({ ...queryParams, dataset }),
    onSuccess: (response) => {
      setExportNotice(response.message)
      toast.success("CSV export queued", {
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
    <div className="flex flex-col gap-5 pb-10 pt-2">
      <Container className="flex flex-col gap-5 p-5 sm:p-6">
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
                  Export CSV
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onClick={() => exportMutation.mutate("overview")}>
                  Overview Time Series (.csv)
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => exportMutation.mutate("orders")}>
                  Orders Breakdown (.csv)
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => exportMutation.mutate("coupons")}>
                  Coupon Performance (.csv)
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </div>
        </div>

        {exportNotice ? (
          <div className="bg-emerald-500/10 border-emerald-500/30 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5">
            <Text size="small" className="text-ui-fg-base">
              {exportNotice}
            </Text>
            <Button variant="transparent" size="small" onClick={() => setExportNotice(null)}>
              Dismiss
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-ui-border-base pt-4">
          <div className="bg-ui-bg-subtle border-ui-border-base inline-flex h-8 items-center gap-0.5 rounded-lg border p-0.5">
            {PRESETS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setPreset(item.value)}
                className={`inline-flex h-full items-center justify-center rounded-md px-3 text-xs font-medium leading-none transition-all ${
                  preset === item.value
                    ? "bg-ui-bg-base text-ui-fg-base shadow-sm"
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

          <div className="w-28">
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

          <div className="w-40">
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
            <div className="w-28">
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
            <div className="w-44">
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
        <Container className="p-5">
          <Text size="small" className="text-ui-fg-error">
            {toErrorMessage(error)}
          </Text>
        </Container>
      ) : null}

      {isLoading || !data ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Container key={i} className="h-32 animate-pulse p-4">
              <div className="bg-ui-bg-subtle h-4 w-24 rounded" />
              <div className="bg-ui-bg-subtle mt-4 h-7 w-28 rounded" />
              <div className="bg-ui-bg-subtle mt-4 h-1.5 w-full rounded-full" />
            </Container>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard
              label="Total Delivered"
              value={formatNumber(data.kpis.total_delivered)}
              hint={`${formatNumber(data.kpis.total_orders)} total orders`}
              icon={<CheckCircleSolid className="text-emerald-600" />}
              accentClass="bg-emerald-500"
              iconWrapClass="bg-emerald-500/10"
              progressPercent={data.kpis.delivery_rate}
              progressBarClass="bg-emerald-500"
              badge={{
                text: formatPercent(data.kpis.delivery_rate),
                color: "green",
              }}
            />
            <KpiCard
              label="Total Returns"
              value={formatNumber(data.kpis.total_returns)}
              hint={`Value: ${formatCurrency(data.kpis.total_return_value, activeCurrency)}`}
              icon={<ArrowUturnLeft className="text-rose-600" />}
              accentClass="bg-rose-500"
              iconWrapClass="bg-rose-500/10"
              progressPercent={data.kpis.return_rate}
              progressBarClass="bg-rose-500"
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
              icon={<ReceiptPercent className="text-violet-600" />}
              accentClass="bg-violet-500"
              iconWrapClass="bg-violet-500/10"
              progressPercent={data.kpis.coupon_usage_rate}
              progressBarClass="bg-violet-500"
              badge={{
                text: `${formatPercent(data.kpis.coupon_usage_rate)} used`,
                color: "purple",
              }}
            />
            <KpiCard
              label="Net Revenue"
              value={formatCurrency(data.kpis.net_revenue, activeCurrency)}
              hint={`Gross: ${formatCurrency(data.kpis.gross_revenue, activeCurrency)}`}
              icon={<CurrencyDollar className="text-blue-600" />}
              accentClass="bg-blue-500"
              iconWrapClass="bg-blue-500/10"
              progressPercent={netRatio}
              progressBarClass="bg-blue-500"
              badge={{
                text: `${formatPercent(netRatio)} net`,
                color: "blue",
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Container className="flex flex-col gap-2 p-5 sm:p-6">
              <Heading level="h2">Delivered vs. Returns</Heading>
              <Text size="small" className="text-ui-fg-subtle mb-1">
                Core fulfillment deliveries compared with non-canceled returns.
              </Text>
              <DeliveredVsReturnsChart data={data.timeseries} />
            </Container>

            <Container className="flex flex-col gap-2 p-5 sm:p-6">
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

          <Container className="flex flex-col gap-3 p-5 sm:p-6">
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
              <div className="px-6 py-10 text-center">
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
                      <Table.HeaderCell className="min-w-[180px] text-right">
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
                          className={`cursor-pointer transition-colors ${
                            isSelected ? "bg-violet-500/10" : ""
                          }`}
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
                            <div className="flex flex-col items-end gap-1">
                              <span className="font-medium tabular-nums">
                                {formatCurrency(row.total_savings, activeCurrency)}
                              </span>
                              <div className="bg-ui-bg-subtle h-1 w-24 overflow-hidden rounded-full">
                                <div
                                  className="h-full rounded-full bg-violet-500"
                                  style={{ width: `${sharePct}%` }}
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
        </>
      )}
    </div>
  )
}
