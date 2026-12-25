import crypto from "crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import type { AnalyticsExportResponse } from "../../../../lib/api-types"
import { ANALYTICS_EXPORT_EVENT, type AnalyticsExportEventPayload } from "../../../../lib/export-events"
import { getActorId, parseWithSchema } from "../../../../lib/http-utils"
import { analyticsExportBodySchema } from "../../../../lib/schemas"
import { getSellerId } from "../../../../lib/seller-context"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse<AnalyticsExportResponse>
): Promise<void> {
  const sellerId = getSellerId(req)
  const body = parseWithSchema(analyticsExportBodySchema, req.body ?? {})
  const dataset = body.dataset ?? "overview"
  const exportId = `exp_${crypto.randomBytes(8).toString("hex")}`

  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  const payload: AnalyticsExportEventPayload = {
    export_id: exportId,
    scope: "vendor",
    dataset,
    filters: body,
    forced_seller_id: sellerId,
    requested_by: getActorId(req),
  }

  await eventBus.emit({
    name: ANALYTICS_EXPORT_EVENT,
    data: payload,
  })

  res.status(202).json({
    export_id: exportId,
    status: "queued",
    dataset,
    message:
      "Your CSV export is running in the background. You will receive a notification when it is ready to download.",
  })
}
