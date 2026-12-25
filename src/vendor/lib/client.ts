import { createClient, vendorAuth } from "@mercurjs/client"
import type {
  AnalyticsExportRequestBody,
  AnalyticsExportResponse,
  AnalyticsOverviewResponse,
  AnalyticsQueryParams,
} from "../../lib/api-types"

declare const __BACKEND_URL__: string

interface AnalyticsVendorClient {
  readonly vendor: {
    readonly analytics: {
      readonly overview: {
        query(input: AnalyticsQueryParams): Promise<AnalyticsOverviewResponse>
      }
      readonly export: {
        mutate(input: AnalyticsExportRequestBody): Promise<AnalyticsExportResponse>
      }
    }
  }
}

export const vendorAnalyticsClient: AnalyticsVendorClient = createClient({
  baseUrl: typeof __BACKEND_URL__ === "undefined" ? "" : __BACKEND_URL__,
  auth: vendorAuth(),
})
