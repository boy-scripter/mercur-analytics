import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { buildExportFailedEmail } from "../lib/export-email"
import { ANALYTICS_EXPORT_EVENT, type AnalyticsExportEventPayload } from "../lib/export-events"
import { resolveExportRecipient } from "../lib/export-recipient"
import { exportAnalyticsWorkflow } from "../workflows/export-analytics"

/** Workflow errors are serialized to plain objects, so `instanceof Error` would miss them. */
function toMessage(err: unknown): string {
  const hasMessage = typeof err === "object" && err !== null && "message" in err
  return hasMessage && typeof err.message === "string" ? err.message : "Unknown export error"
}

export default async function analyticsExportSubscriber({
  event: { data },
  container,
}: SubscriberArgs<AnalyticsExportEventPayload>): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    const { result } = await exportAnalyticsWorkflow(container).run({ input: data })
    logger.info(
      `[mercur-analytics] Export ${data.export_id} (${data.dataset}, ${data.scope}) emailed: ${result.filename} (${result.rowCount} rows)`
    )
  } catch (err) {
    logger.error(`[mercur-analytics] Export ${data.export_id} failed: ${toMessage(err)}`)

    try {
      const to = await resolveExportRecipient(container, data.scope, data.requested_by)
      await container.resolve(Modules.NOTIFICATION).createNotifications({
        to,
        channel: "email",
        template: "analytics-export-failed",
        trigger_type: ANALYTICS_EXPORT_EVENT,
        idempotency_key: `${data.export_id}:failed`,
        data: { export_id: data.export_id, dataset: data.dataset },
        content: buildExportFailedEmail(data.dataset, data.export_id),
      })
    } catch (emailErr) {
      logger.error(
        `[mercur-analytics] Could not email the failure of export ${data.export_id}: ${toMessage(emailErr)}. Check that a notification provider is configured for the "email" channel.`
      )
    }
  }
}

export const config: SubscriberConfig = {
  event: ANALYTICS_EXPORT_EVENT,
}
