import crypto from "crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import type { AnalyticsExportResponse } from "../../../../lib/api-types"
import { ANALYTICS_EXPORT_EVENT, type AnalyticsExportEventPayload } from "../../../../lib/export-events"
import { resolveExportRecipient } from "../../../../lib/export-recipient"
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
  const requestedBy = getActorId(req)
  // Resolved before queueing, so a missing address is reported now instead of failing later.
  const email = await resolveExportRecipient(req.scope, "vendor", requestedBy)
  const exportId = `exp_${crypto.randomBytes(8).toString("hex")}`

  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  const payload: AnalyticsExportEventPayload = {
    export_id: exportId,
    scope: "vendor",
    dataset,
    filters: body,
    forced_seller_id: sellerId,
    requested_by: requestedBy,
  }

  await eventBus.emit({
    name: ANALYTICS_EXPORT_EVENT,
    data: payload,
  })

  res.status(202).json({
    export_id: exportId,
    status: "queued",
    dataset,
    message: `Your CSV export is being prepared and will be emailed to ${email}.`,
  })
}
