import { ChartBar } from "@medusajs/icons"
import type { RouteConfig } from "@mercurjs/dashboard-sdk"
import { AnalyticsDashboard } from "../../../ui/analytics-dashboard"
import { adminAnalyticsClient } from "../../lib/client"

export const config: RouteConfig = {
  label: "Analytics",
  icon: ChartBar,
  rank: 20,
}

export default function AdminAnalyticsPage() {
  return (
    <AnalyticsDashboard
      scope="admin"
      fetchOverview={(params) => adminAnalyticsClient.admin.analytics.overview.query(params)}
      requestExport={(body) => adminAnalyticsClient.admin.analytics.export.mutate(body)}
    />
  )
}
