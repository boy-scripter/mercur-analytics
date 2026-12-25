import { ChartBar } from "@medusajs/icons"
import type { RouteConfig } from "@mercurjs/dashboard-sdk"
import { AnalyticsDashboard } from "../../../ui/analytics-dashboard"
import { vendorAnalyticsClient } from "../../lib/client"

export const config: RouteConfig = {
  label: "Analytics",
  icon: ChartBar,
  rank: 20,
}

export default function VendorAnalyticsPage() {
  return (
    <AnalyticsDashboard
      scope="vendor"
      fetchOverview={(params) => vendorAnalyticsClient.vendor.analytics.overview.query(params)}
      requestExport={(body) => vendorAnalyticsClient.vendor.analytics.export.mutate(body)}
    />
  )
}
