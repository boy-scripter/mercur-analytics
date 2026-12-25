import { adminAuth, createClient } from "@mercurjs/client"
import type {
  AnalyticsExportRequestBody,
  AnalyticsExportResponse,
  AnalyticsOverviewResponse,
  AnalyticsQueryParams,
} from "../../lib/api-types"

declare const __BACKEND_URL__: string

interface AnalyticsAdminClient {
  readonly admin: {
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

export const adminAnalyticsClient: AnalyticsAdminClient = createClient({
  baseUrl: typeof __BACKEND_URL__ === "undefined" ? "" : __BACKEND_URL__,
  auth: adminAuth(),
})
