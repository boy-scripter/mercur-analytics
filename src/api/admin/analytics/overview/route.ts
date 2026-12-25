import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { AnalyticsOverviewResponse } from "../../../../lib/api-types"
import { computeAnalytics } from "../../../../lib/analytics-query"
import { parseWithSchema } from "../../../../lib/http-utils"
import { analyticsQuerySchema } from "../../../../lib/schemas"

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<AnalyticsOverviewResponse>
): Promise<void> {
  const parsed = parseWithSchema(analyticsQuerySchema, req.query)
  const { overview } = await computeAnalytics(req.scope, parsed, {
    includeSellers: true,
  })
  res.json(overview)
}
