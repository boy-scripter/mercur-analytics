import type { AnalyticsExportDataset, AnalyticsQueryParams, AnalyticsScope } from "./api-types"

export const ANALYTICS_EXPORT_EVENT = "analytics.export.requested"

export interface AnalyticsExportEventPayload {
  readonly export_id: string
  readonly scope: AnalyticsScope
  readonly dataset: AnalyticsExportDataset
  readonly filters: AnalyticsQueryParams
  readonly forced_seller_id?: string | undefined
  readonly requested_by?: string | undefined
}
