import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { ANALYTICS_EXPORT_EVENT, type AnalyticsExportEventPayload } from "../lib/export-events"
import { exportAnalyticsWorkflow } from "../workflows/export-analytics"

export default async function analyticsExportSubscriber({
  event: { data },
  container,
}: SubscriberArgs<AnalyticsExportEventPayload>): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    const { result } = await exportAnalyticsWorkflow(container).run({ input: data })
    logger.info(
      `[mercur-analytics] Export ${data.export_id} (${data.dataset}, ${data.scope}) completed: ${result.filename} (${result.rowCount} rows)`
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown export error"
    logger.error(`[mercur-analytics] Export ${data.export_id} failed: ${message}`)

    try {
      const notificationModule = container.resolve(Modules.NOTIFICATION)
      await notificationModule.createNotifications({
        to: data.requested_by ?? data.forced_seller_id ?? "",
        channel: "feed",
        template: data.scope === "vendor" ? "vendor-analytics-export" : "admin-ui",
        data: {
          title: "Analytics CSV export failed",
          description: `Export ${data.export_id} (${data.dataset}) failed: ${message}`,
          export_id: data.export_id,
          scope: data.scope,
          seller_id: data.forced_seller_id ?? null,
          error: message,
        },
      })
    } catch {
      // Avoid masking the original error if the feed provider is not configured.
    }
  }
}

export const config: SubscriberConfig = {
  event: ANALYTICS_EXPORT_EVENT,
}
