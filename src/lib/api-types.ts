export type DateRangePreset = "today" | "yesterday" | "7d" | "30d" | "90d" | "365d" | "custom"

export type AnalyticsGranularity = "day" | "week" | "month"

export type AnalyticsExportDataset = "overview" | "orders" | "coupons"

export type AnalyticsScope = "admin" | "vendor"

export interface AnalyticsQueryParams {
  readonly preset?: DateRangePreset | undefined
  readonly from?: string | undefined
  readonly to?: string | undefined
  readonly granularity?: AnalyticsGranularity | undefined
  readonly coupon_code?: string | undefined
  readonly currency_code?: string | undefined
  readonly seller_id?: string | undefined
}

export interface AnalyticsKpis {
  readonly total_orders: number
  readonly total_delivered: number
  readonly delivery_rate: number
  readonly total_returns: number
  readonly return_rate: number
  readonly total_return_value: number
  readonly total_coupon_savings: number
  readonly coupon_orders_count: number
  readonly coupon_usage_rate: number
  readonly avg_coupon_saving: number
  readonly gross_revenue: number
  readonly net_revenue: number
}

export interface AnalyticsTimeseriesPoint {
  readonly bucket: string
  readonly label: string
  readonly orders: number
  readonly delivered: number
  readonly returns: number
  readonly coupon_savings: number
  readonly coupon_orders: number
  readonly gross_revenue: number
}

export interface CouponPerformanceRow {
  readonly code: string
  readonly orders_count: number
  readonly total_savings: number
  readonly avg_saving: number
  readonly gross_order_value: number
  readonly returns_count: number
  readonly return_rate: number
}

export interface SellerOption {
  readonly id: string
  readonly name: string
}

export interface AnalyticsOverviewResponse {
  readonly range: {
    readonly preset: DateRangePreset
    readonly from: string
    readonly to: string
    readonly granularity: AnalyticsGranularity
  }
  readonly currency_code: string
  readonly available_currencies: readonly string[]
  readonly available_coupons: readonly string[]
  readonly sellers: readonly SellerOption[]
  readonly applied_filters: {
    readonly coupon_code: string | null
    readonly seller_id: string | null
    readonly currency_code: string
  }
  readonly kpis: AnalyticsKpis
  readonly timeseries: readonly AnalyticsTimeseriesPoint[]
  readonly coupons: readonly CouponPerformanceRow[]
  readonly status_breakdown: {
    readonly delivered: number
    readonly returned: number
    readonly canceled: number
    readonly in_progress: number
  }
}

export interface AnalyticsExportRequestBody extends AnalyticsQueryParams {
  readonly dataset?: AnalyticsExportDataset
}

export interface AnalyticsExportResponse {
  readonly export_id: string
  readonly status: "queued"
  readonly dataset: AnalyticsExportDataset
  readonly message: string
}
