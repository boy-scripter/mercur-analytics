import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type {
  AnalyticsExportDataset,
  AnalyticsOverviewResponse,
  AnalyticsQueryParams,
  AnalyticsTimeseriesPoint,
  CouponPerformanceRow,
  SellerOption,
} from "./api-types"
import { toCsv } from "./csv"
import { enumerateBuckets, formatBucketLabel, resolveDateRange, toBucketKey } from "./date-range"

const PAGE_SIZE = 200
const MAX_PAGES = 500 // safety cap: 100,000 orders

interface RawAdjustment {
  readonly code?: string | null
  readonly promotion_id?: string | null
  readonly amount?: unknown
  readonly raw_amount?: unknown
}

interface RawLineItem {
  readonly discount_total?: unknown
  readonly total?: unknown
  readonly adjustments?: readonly RawAdjustment[] | null
}

interface RawShippingMethod {
  readonly discount_total?: unknown
  readonly adjustments?: readonly RawAdjustment[] | null
}

interface RawFulfillment {
  readonly id?: string
  readonly delivered_at?: string | Date | null
  readonly canceled_at?: string | Date | null
}

interface RawSellerRef {
  readonly id?: string
  readonly name?: string | null
}

interface RawOrder {
  readonly id: string
  readonly display_id?: number | string | null
  readonly status?: string | null
  readonly currency_code?: string | null
  readonly created_at?: string | Date | null
  readonly total?: unknown
  readonly subtotal?: unknown
  readonly discount_total?: unknown
  readonly discount_subtotal?: unknown
  readonly seller?: RawSellerRef | null
  readonly fulfillments?: readonly RawFulfillment[] | null
  readonly items?: readonly RawLineItem[] | null
  readonly shipping_methods?: readonly RawShippingMethod[] | null
}

interface RawReturn {
  readonly id: string
  readonly order_id?: string | null
  readonly status?: string | null
  readonly refund_amount?: unknown
  readonly created_at?: string | Date | null
  readonly canceled_at?: string | Date | null
}

interface NormalizedOrder {
  readonly id: string
  readonly displayId: string
  readonly status: string
  readonly currencyCode: string
  readonly createdAt: Date
  readonly total: number
  readonly discountTotal: number
  readonly sellerId: string | null
  readonly sellerName: string
  readonly isDelivered: boolean
  readonly deliveredAt: Date | null
  readonly couponSavingsByCode: ReadonlyMap<string, number>
  readonly totalCouponSavings: number
}

interface NormalizedReturn {
  readonly id: string
  readonly orderId: string
  readonly refundAmount: number
  readonly createdAt: Date
}

function toNumber(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0
  }
  if (typeof value === "string") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  if (typeof value === "object" && value !== null) {
    const record = value as {
      readonly numeric?: unknown
      readonly value?: unknown
      readonly valueOf?: () => unknown
    }
    if (typeof record.numeric === "number" && Number.isFinite(record.numeric)) {
      return record.numeric
    }
    if (typeof record.value === "string" || typeof record.value === "number") {
      const parsed = Number(record.value)
      return Number.isFinite(parsed) ? parsed : 0
    }
    if (typeof record.valueOf === "function") {
      const primitive = record.valueOf()
      if (primitive !== value) {
        return toNumber(primitive)
      }
    }
  }
  return 0
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) {
    return null
  }
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function extractCouponSavings(
  order: RawOrder,
  promoCodeById: ReadonlyMap<string, string>
): {
  readonly byCode: ReadonlyMap<string, number>
  readonly total: number
} {
  const byCode = new Map<string, number>()

  const addAdjustment = (adj: RawAdjustment) => {
    const rawAmount = toNumber(adj.amount) || toNumber(adj.raw_amount)
    const amount = Math.abs(rawAmount)
    if (amount <= 0) {
      return
    }
    const promoId = adj.promotion_id?.trim()
    const rawCode = adj.code?.trim() || (promoId ? promoCodeById.get(promoId) : undefined)
    const code = rawCode ? rawCode.toUpperCase() : "DISCOUNT"
    byCode.set(code, round2((byCode.get(code) ?? 0) + amount))
  }

  for (const item of order.items ?? []) {
    for (const adj of item.adjustments ?? []) {
      addAdjustment(adj)
    }
  }

  for (const method of order.shipping_methods ?? []) {
    for (const adj of method.adjustments ?? []) {
      addAdjustment(adj)
    }
  }

  let total = 0
  for (const amount of byCode.values()) {
    total += amount
  }

  // Fallback to item/shipping/order discount totals if adjustments were empty.
  if (total === 0) {
    let fallbackDiscount = Math.abs(toNumber(order.discount_total))
    if (fallbackDiscount === 0) {
      fallbackDiscount = Math.abs(toNumber(order.discount_subtotal))
    }
    if (fallbackDiscount === 0) {
      for (const item of order.items ?? []) {
        fallbackDiscount += Math.abs(toNumber(item.discount_total))
      }
      for (const method of order.shipping_methods ?? []) {
        fallbackDiscount += Math.abs(toNumber(method.discount_total))
      }
    }
    total = round2(fallbackDiscount)
    if (total > 0 && byCode.size === 0) {
      byCode.set("DISCOUNT", total)
    }
  }

  return { byCode, total: round2(total) }
}

function normalizeOrder(
  raw: RawOrder,
  promoCodeById: ReadonlyMap<string, string>
): NormalizedOrder | null {
  const createdAt = toDate(raw.created_at)
  if (!createdAt) {
    return null
  }

  const activeFulfillments = (raw.fulfillments ?? []).filter((f) => !f.canceled_at)
  let deliveredAt: Date | null = null
  for (const f of activeFulfillments) {
    const d = toDate(f.delivered_at)
    if (d && (!deliveredAt || d.getTime() < deliveredAt.getTime())) {
      deliveredAt = d
    }
  }

  const couponInfo = extractCouponSavings(raw, promoCodeById)

  return {
    id: raw.id,
    displayId: raw.display_id !== null && raw.display_id !== undefined ? String(raw.display_id) : raw.id,
    status: raw.status ?? "pending",
    currencyCode: (raw.currency_code ?? "").trim().toLowerCase(),
    createdAt,
    total: round2(toNumber(raw.total)),
    discountTotal: round2(Math.max(0, toNumber(raw.discount_total), couponInfo.total)),
    sellerId: raw.seller?.id?.trim() || null,
    sellerName: raw.seller?.name?.trim() || raw.seller?.id?.trim() || "Unknown",
    isDelivered: deliveredAt !== null,
    deliveredAt,
    couponSavingsByCode: couponInfo.byCode,
    totalCouponSavings: couponInfo.total,
  }
}

async function fetchDefaultStoreCurrency(scope: MedusaContainer): Promise<string> {
  try {
    const query = scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "store",
      fields: ["supported_currencies.currency_code", "supported_currencies.is_default"],
      pagination: { take: 1, skip: 0 },
    })
    const store = data[0] as
      | {
          readonly supported_currencies?: readonly {
            readonly currency_code?: string
            readonly is_default?: boolean
          }[]
        }
      | undefined
    const currencies = store?.supported_currencies ?? []
    const defaultCurrency = currencies.find((c) => c.is_default)?.currency_code ?? currencies[0]?.currency_code
    return defaultCurrency ? defaultCurrency.trim().toLowerCase() : "usd"
  } catch {
    return "usd"
  }
}

async function fetchSellers(scope: MedusaContainer): Promise<readonly SellerOption[]> {
  try {
    const query = scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "seller",
      fields: ["id", "name"],
      pagination: { take: 200, skip: 0 },
    })
    const sellers: SellerOption[] = []
    for (const row of data) {
      const s = row as RawSellerRef
      if (!s.id) {
        continue
      }
      sellers.push({ id: s.id, name: s.name?.trim() || s.id })
    }
    sellers.sort((a, b) => a.name.localeCompare(b.name))
    return sellers
  } catch {
    return []
  }
}

async function fetchSellerOrderIds(scope: MedusaContainer, sellerId: string): Promise<readonly string[]> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  try {
    const { data } = await query.graph({
      entity: "seller",
      fields: ["id", "orders.id"],
      filters: { id: sellerId },
      pagination: { take: 1, skip: 0 },
    })
    const seller = data[0] as { readonly orders?: readonly { readonly id?: string }[] } | undefined
    return (seller?.orders ?? []).map((o) => o.id).filter((id): id is string => Boolean(id))
  } catch {
    return []
  }
}

async function fetchOrders(
  scope: MedusaContainer,
  fromIso: string,
  toIso: string,
  sellerId: string | null
): Promise<readonly NormalizedOrder[]> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)

  let allowedOrderIds: Set<string> | null = null
  if (sellerId) {
    const ids = await fetchSellerOrderIds(scope, sellerId)
    if (ids.length === 0) {
      return []
    }
    allowedOrderIds = new Set(ids)
  }

  const rawOrders: RawOrder[] = []
  const orderFilters: Record<string, unknown> = {
    created_at: {
      $gte: fromIso,
      $lte: toIso,
    },
  }
  if (allowedOrderIds && allowedOrderIds.size <= 2000) {
    orderFilters.id = [...allowedOrderIds]
  }

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "status",
        "currency_code",
        "created_at",
        "total",
        "subtotal",
        "discount_total",
        "discount_subtotal",
        "seller.id",
        "seller.name",
        "fulfillments.id",
        "fulfillments.delivered_at",
        "fulfillments.canceled_at",
        "items.total",
        "items.discount_total",
        "items.adjustments.code",
        "items.adjustments.promotion_id",
        "items.adjustments.amount",
        "shipping_methods.discount_total",
        "shipping_methods.adjustments.code",
        "shipping_methods.adjustments.promotion_id",
        "shipping_methods.adjustments.amount",
      ],
      filters: orderFilters,
      pagination: { take: PAGE_SIZE, skip: page * PAGE_SIZE },
    })

    for (const row of data) {
      rawOrders.push(row as RawOrder)
    }

    if (data.length < PAGE_SIZE) {
      break
    }
  }

  // Resolve promotion codes for any adjustments that carry promotion_id without code.
  const missingPromoIds = new Set<string>()
  for (const order of rawOrders) {
    for (const item of order.items ?? []) {
      for (const adj of item.adjustments ?? []) {
        if (!adj.code?.trim() && adj.promotion_id?.trim()) {
          missingPromoIds.add(adj.promotion_id.trim())
        }
      }
    }
    for (const method of order.shipping_methods ?? []) {
      for (const adj of method.adjustments ?? []) {
        if (!adj.code?.trim() && adj.promotion_id?.trim()) {
          missingPromoIds.add(adj.promotion_id.trim())
        }
      }
    }
  }

  const promoCodeById = new Map<string, string>()
  if (missingPromoIds.size > 0) {
    try {
      const { data: promos } = await query.graph({
        entity: "promotion",
        fields: ["id", "code"],
        filters: { id: [...missingPromoIds] },
        pagination: { take: missingPromoIds.size, skip: 0 },
      })
      for (const p of promos) {
        const promo = p as { readonly id?: string; readonly code?: string | null }
        if (promo.id && promo.code?.trim()) {
          promoCodeById.set(promo.id, promo.code.trim().toUpperCase())
        }
      }
    } catch {
      // Fallback to raw adjustment code / DISCOUNT bucket if promotion lookup is unavailable.
    }
  }

  const orders: NormalizedOrder[] = []
  for (const raw of rawOrders) {
    const normalized = normalizeOrder(raw, promoCodeById)
    if (!normalized) {
      continue
    }
    if (sellerId && normalized.sellerId !== sellerId && (!allowedOrderIds || !allowedOrderIds.has(normalized.id))) {
      continue
    }
    orders.push(normalized)
  }

  return orders
}

async function fetchReturnsByOrderIds(
  scope: MedusaContainer,
  orderIds: readonly string[]
): Promise<readonly NormalizedReturn[]> {
  if (orderIds.length === 0) {
    return []
  }

  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const returns: NormalizedReturn[] = []
  const CHUNK_SIZE = 200

  for (let i = 0; i < orderIds.length; i += CHUNK_SIZE) {
    const chunk = orderIds.slice(i, i + CHUNK_SIZE)
    try {
      const { data } = await query.graph({
        entity: "return",
        fields: ["id", "order_id", "status", "refund_amount", "created_at", "canceled_at"],
        filters: { order_id: chunk },
        pagination: { take: 1000, skip: 0 },
      })

      for (const row of data) {
        const r = row as RawReturn
        if (!r.order_id || r.canceled_at || r.status === "canceled") {
          continue
        }
        const createdAt = toDate(r.created_at)
        if (!createdAt) {
          continue
        }
        returns.push({
          id: r.id,
          orderId: r.order_id,
          refundAmount: round2(Math.max(0, toNumber(r.refund_amount))),
          createdAt,
        })
      }
    } catch {
      // If the return entity has no records or is unavailable in this setup, skip gracefully.
      break
    }
  }

  return returns
}

export interface AnalyticsComputation {
  readonly overview: AnalyticsOverviewResponse
  readonly orders: readonly NormalizedOrder[]
  readonly returnsByOrderId: ReadonlyMap<string, readonly NormalizedReturn[]>
}

export async function computeAnalytics(
  scope: MedusaContainer,
  params: AnalyticsQueryParams,
  options: { readonly includeSellers: boolean; readonly forcedSellerId?: string | undefined }
): Promise<AnalyticsComputation> {
  const range = resolveDateRange({
    preset: params.preset,
    from: params.from,
    to: params.to,
    granularity: params.granularity,
  })

  const effectiveSellerId = options.forcedSellerId ?? (params.seller_id?.trim() || null)
  const requestedCoupon = params.coupon_code?.trim().toUpperCase() || null
  const requestedCurrency = params.currency_code?.trim().toLowerCase() || null

  const [allOrders, defaultStoreCurrency, sellers] = await Promise.all([
    fetchOrders(scope, range.fromIso, range.toIso, effectiveSellerId),
    fetchDefaultStoreCurrency(scope),
    options.includeSellers ? fetchSellers(scope) : Promise.resolve([]),
  ])

  const currencySet = new Set<string>()
  for (const order of allOrders) {
    if (order.currencyCode) {
      currencySet.add(order.currencyCode)
    }
  }
  const availableCurrencies =
    currencySet.size > 0 ? [...currencySet].sort() : [defaultStoreCurrency]

  const activeCurrency =
    requestedCurrency && currencySet.has(requestedCurrency)
      ? requestedCurrency
      : currencySet.has(defaultStoreCurrency)
        ? defaultStoreCurrency
        : (availableCurrencies[0] ?? defaultStoreCurrency)

  const currencyOrders = allOrders.filter(
    (o) => !o.currencyCode || o.currencyCode === activeCurrency
  )

  const returns = await fetchReturnsByOrderIds(
    scope,
    currencyOrders.map((o) => o.id)
  )

  const returnsByOrderId = new Map<string, NormalizedReturn[]>()
  for (const ret of returns) {
    const existing = returnsByOrderId.get(ret.orderId)
    if (existing) {
      existing.push(ret)
    } else {
      returnsByOrderId.set(ret.orderId, [ret])
    }
  }

  // Collect all coupon codes across the selected date/seller/currency slice.
  const couponMap = new Map<
    string,
    {
      ordersCount: number
      totalSavings: number
      grossOrderValue: number
      returnsCount: number
    }
  >()

  for (const order of currencyOrders) {
    const orderReturnsCount = returnsByOrderId.get(order.id)?.length ?? 0
    for (const [code, saving] of order.couponSavingsByCode.entries()) {
      const stats = couponMap.get(code) ?? {
        ordersCount: 0,
        totalSavings: 0,
        grossOrderValue: 0,
        returnsCount: 0,
      }
      stats.ordersCount += 1
      stats.totalSavings = round2(stats.totalSavings + saving)
      stats.grossOrderValue = round2(stats.grossOrderValue + order.total)
      if (orderReturnsCount > 0) {
        stats.returnsCount += 1
      }
      couponMap.set(code, stats)
    }
  }

  const availableCoupons = [...couponMap.keys()].sort()

  const allCouponRows: CouponPerformanceRow[] = [...couponMap.entries()]
    .map(([code, stats]) => ({
      code,
      orders_count: stats.ordersCount,
      total_savings: round2(stats.totalSavings),
      avg_saving: stats.ordersCount > 0 ? round2(stats.totalSavings / stats.ordersCount) : 0,
      gross_order_value: round2(stats.grossOrderValue),
      returns_count: stats.returnsCount,
      return_rate:
        stats.ordersCount > 0 ? round2((stats.returnsCount / stats.ordersCount) * 100) : 0,
    }))
    .sort((a, b) => b.total_savings - a.total_savings)

  const filteredCoupons = requestedCoupon
    ? allCouponRows.filter((row) => row.code === requestedCoupon)
    : allCouponRows

  // Initialize timeseries buckets.
  const bucketKeys = enumerateBuckets(range)
  const bucketMap = new Map<
    string,
    {
      orders: number
      delivered: number
      returns: number
      couponSavings: number
      couponOrders: number
      grossRevenue: number
    }
  >()
  for (const key of bucketKeys) {
    bucketMap.set(key, {
      orders: 0,
      delivered: 0,
      returns: 0,
      couponSavings: 0,
      couponOrders: 0,
      grossRevenue: 0,
    })
  }

  let totalDelivered = 0
  let totalReturns = 0
  let totalReturnValue = 0
  let totalCouponSavings = 0
  let couponOrdersCount = 0
  let grossRevenue = 0
  let returnedOrdersCount = 0
  let canceledOrdersCount = 0
  let inProgressOrdersCount = 0
  let deliveredNotReturnedCount = 0

  for (const order of currencyOrders) {
    const orderBucketKey = toBucketKey(order.createdAt, range.granularity)
    const orderBucket = bucketMap.get(orderBucketKey)
    const orderReturns = returnsByOrderId.get(order.id) ?? []

    if (orderBucket) {
      orderBucket.orders += 1
      orderBucket.grossRevenue = round2(orderBucket.grossRevenue + order.total)
    }

    grossRevenue = round2(grossRevenue + order.total)

    if (order.isDelivered) {
      totalDelivered += 1
      const deliveredBucketKey = toBucketKey(order.deliveredAt ?? order.createdAt, range.granularity)
      const deliveredBucket = bucketMap.get(deliveredBucketKey)
      if (deliveredBucket) {
        deliveredBucket.delivered += 1
      }
    }

    if (orderReturns.length > 0) {
      returnedOrdersCount += 1
      for (const ret of orderReturns) {
        totalReturns += 1
        totalReturnValue = round2(totalReturnValue + ret.refundAmount)
        const retBucketKey = toBucketKey(ret.createdAt, range.granularity)
        const retBucket = bucketMap.get(retBucketKey)
        if (retBucket) {
          retBucket.returns += 1
        }
      }
    } else if (order.status === "canceled") {
      canceledOrdersCount += 1
    } else if (order.isDelivered) {
      deliveredNotReturnedCount += 1
    } else {
      inProgressOrdersCount += 1
    }

    const couponSavingForFilter = requestedCoupon
      ? (order.couponSavingsByCode.get(requestedCoupon) ?? 0)
      : order.totalCouponSavings

    if (couponSavingForFilter > 0) {
      couponOrdersCount += 1
      totalCouponSavings = round2(totalCouponSavings + couponSavingForFilter)
      if (orderBucket) {
        orderBucket.couponOrders += 1
        orderBucket.couponSavings = round2(orderBucket.couponSavings + couponSavingForFilter)
      }
    }
  }

  const totalOrders = currencyOrders.length
  const timeseries: AnalyticsTimeseriesPoint[] = bucketKeys.map((bucket) => {
    const data = bucketMap.get(bucket)
    return {
      bucket,
      label: formatBucketLabel(bucket, range.granularity),
      orders: data?.orders ?? 0,
      delivered: data?.delivered ?? 0,
      returns: data?.returns ?? 0,
      coupon_savings: round2(data?.couponSavings ?? 0),
      coupon_orders: data?.couponOrders ?? 0,
      gross_revenue: round2(data?.grossRevenue ?? 0),
    }
  })

  const overview: AnalyticsOverviewResponse = {
    range: {
      preset: range.preset,
      from: range.fromIso,
      to: range.toIso,
      granularity: range.granularity,
    },
    currency_code: activeCurrency,
    available_currencies: availableCurrencies,
    available_coupons: availableCoupons,
    sellers,
    applied_filters: {
      coupon_code: requestedCoupon,
      seller_id: effectiveSellerId,
      currency_code: activeCurrency,
    },
    kpis: {
      total_orders: totalOrders,
      total_delivered: totalDelivered,
      delivery_rate: totalOrders > 0 ? round2((totalDelivered / totalOrders) * 100) : 0,
      total_returns: totalReturns,
      return_rate:
        totalDelivered > 0
          ? round2((totalReturns / totalDelivered) * 100)
          : totalOrders > 0
            ? round2((totalReturns / totalOrders) * 100)
            : 0,
      total_return_value: round2(totalReturnValue),
      total_coupon_savings: round2(totalCouponSavings),
      coupon_orders_count: couponOrdersCount,
      coupon_usage_rate: totalOrders > 0 ? round2((couponOrdersCount / totalOrders) * 100) : 0,
      avg_coupon_saving:
        couponOrdersCount > 0 ? round2(totalCouponSavings / couponOrdersCount) : 0,
      gross_revenue: round2(grossRevenue),
      net_revenue: round2(Math.max(0, grossRevenue - totalReturnValue)),
    },
    timeseries,
    coupons: filteredCoupons,
    // Each order has exactly one status here, so the segments add up to total_orders.
    status_breakdown: {
      delivered: deliveredNotReturnedCount,
      returned: returnedOrdersCount,
      canceled: canceledOrdersCount,
      in_progress: inProgressOrdersCount,
    },
  }

  return {
    overview,
    orders: currencyOrders,
    returnsByOrderId,
  }
}

export function buildAnalyticsCsv(
  computation: AnalyticsComputation,
  dataset: AnalyticsExportDataset
): { readonly filename: string; readonly content: string; readonly rowCount: number } {
  const { overview, orders, returnsByOrderId } = computation
  const fromShort = overview.range.from.slice(0, 10)
  const toShort = overview.range.to.slice(0, 10)
  const scopeTag = overview.applied_filters.seller_id ? `seller-${overview.applied_filters.seller_id}` : "all"
  const couponTag = overview.applied_filters.coupon_code ? `-${overview.applied_filters.coupon_code}` : ""
  const filename = `analytics-${dataset}-${scopeTag}${couponTag}-${fromShort}-to-${toShort}.csv`

  if (dataset === "coupons") {
    const headers = [
      "Coupon Code",
      "Orders Used",
      "Total Savings",
      "Avg Saving Per Order",
      "Gross Order Value",
      "Returns Count",
      "Return Rate (%)",
      "Currency",
    ]
    const rows = overview.coupons.map((row) => [
      row.code,
      row.orders_count,
      row.total_savings,
      row.avg_saving,
      row.gross_order_value,
      row.returns_count,
      row.return_rate,
      overview.currency_code.toUpperCase(),
    ])
    return { filename, content: toCsv(headers, rows), rowCount: rows.length }
  }

  if (dataset === "orders") {
    const headers = [
      "Order ID",
      "Display ID",
      "Created At",
      "Seller",
      "Status",
      "Delivered",
      "Delivered At",
      "Returns Count",
      "Return Value",
      "Coupon Codes",
      "Coupon Savings",
      "Order Total",
      "Currency",
    ]
    const rows = orders.map((order) => {
      const orderReturns = returnsByOrderId.get(order.id) ?? []
      const returnValue = round2(
        orderReturns.reduce((sum, ret) => sum + ret.refundAmount, 0)
      )
      return [
        order.id,
        order.displayId,
        order.createdAt.toISOString(),
        order.sellerName,
        order.status,
        order.isDelivered ? "Yes" : "No",
        order.deliveredAt ? order.deliveredAt.toISOString() : "",
        orderReturns.length,
        returnValue,
        [...order.couponSavingsByCode.keys()].join("|"),
        order.totalCouponSavings,
        order.total,
        overview.currency_code.toUpperCase(),
      ]
    })
    return { filename, content: toCsv(headers, rows), rowCount: rows.length }
  }

  const headers = [
    "Period",
    "Label",
    "Orders",
    "Delivered",
    "Returns",
    "Coupon Orders",
    "Coupon Savings",
    "Gross Revenue",
    "Currency",
  ]
  const rows = overview.timeseries.map((point) => [
    point.bucket,
    point.label,
    point.orders,
    point.delivered,
    point.returns,
    point.coupon_orders,
    point.coupon_savings,
    point.gross_revenue,
    overview.currency_code.toUpperCase(),
  ])
  return { filename, content: toCsv(headers, rows), rowCount: rows.length }
}
